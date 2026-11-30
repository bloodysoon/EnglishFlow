import { READ_ONLY_UI_TEST } from "../../lib/read-only-ui-test.ts";

// Streak freezes, applied as the web applies them. use_streak_freezes fills
// the days missed since the last practice day with earned freezes, and
// returns every frozen day. It only fills days before the latest practice
// day (the latest xp_events day), so it must run before the day's first
// write that earns XP, or a missed day can never be filled. Those writes are
// review_word (Review) and award_known_word_xp, via triage_word and
// add_dictionary_word (Discover's "I know it"). The web calls it on almost
// every page, review included.
//
// Here:
// - one shared call per account at a time: every caller joins it;
// - a success is reused for the rest of that UTC day, except within EDGE_MIN
//   of a UTC midnight: there, a phone clock off by a few minutes could be in
//   another day than the server, so nothing is reused and each caller asks
//   the server again (it's idempotent);
// - a failure is never reused: the next caller asks again;
// - beforePractice holds back an XP write only when the server couldn't be
//   reached, since then the write would fail too. When the server answered
//   with an error, the write goes ahead, as on the web (which logs it and
//   carries on).
//
// Pure, so Node tests it directly.

export type FreezeOutcome = { ok: true; days: string[] } | { ok: false; offline: boolean };
type RpcClient = { rpc: (fn: "use_streak_freezes") => PromiseLike<{ data: unknown; error: unknown; status?: number }> };

export const EDGE_MIN = 15;
const DAY_MIN = 24 * 60;

// The UTC day a success may be reused for, or null near a UTC midnight.
export function reuseDay(nowMs: number): string | null {
  const d = new Date(nowMs);
  const min = d.getUTCHours() * 60 + d.getUTCMinutes();
  return min < EDGE_MIN || min >= DAY_MIN - EDGE_MIN ? null : d.toISOString().slice(0, 10);
}

// isolated: the read-only UI test (lib/read-only-ui-test.ts): no use_streak_freezes call at all; the outcome is a
// failure (days null, nothing reused), never invented frozen days.
export function createFreezes(now: () => number = Date.now, isolated: boolean = READ_ONLY_UI_TEST) {
  const done = new Map<string, string[]>(); // `${userId}:${day}` → frozen days
  const flying = new Map<string, Promise<FreezeOutcome>>(); // userId → the running call

  function run(client: RpcClient, userId: string): Promise<FreezeOutcome> {
    if (isolated) return Promise.resolve({ ok: false, offline: false });
    const day = reuseDay(now());
    const days = day ? done.get(`${userId}:${day}`) : undefined;
    if (days) return Promise.resolve({ ok: true, days });
    const running = flying.get(userId);
    if (running) return running;

    const call = (async (): Promise<FreezeOutcome> => {
      try {
        const { data, error, status } = await client.rpc("use_streak_freezes");
        if (error) return { ok: false, offline: status === 0 };
        return { ok: true, days: Array.isArray(data) ? data.map(String) : [] };
      } catch {
        return { ok: false, offline: true };
      }
    })();
    flying.set(userId, call);
    void call.then((o) => {
      flying.delete(userId);
      // Reused only when the call both started and ended in the same safe stretch of one day.
      if (o.ok && day && reuseDay(now()) === day) done.set(`${userId}:${day}`, o.days);
    });
    return call;
  }

  return {
    // For screens: the frozen days, or null when unknown (they fall back).
    days: (client: RpcClient, userId: string) => run(client, userId).then((o) => (o.ok ? o.days : null)),
    // Before an XP write: "offline" means don't send it (it would forfeit a
    // freeze, and would fail anyway); null means go ahead.
    beforePractice: (client: RpcClient, userId: string) => run(client, userId).then((o): "offline" | null => (!o.ok && o.offline ? "offline" : null)),
  };
}

const freezes = createFreezes();
export const applyStreakFreezes = freezes.days;
export const beforePractice = freezes.beforePractice;
