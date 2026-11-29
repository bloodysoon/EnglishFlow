// The learner's time zone for local-time achievements, stored by the server with its history
// (my_time_zone / set_my_time_zone). Rules:
// - the first zone is registered automatically, from the device's own IANA zone (never a fallback);
// - an existing zone is never changed silently (travel, another device): only changeTimeZone, called after
//   the learner confirms in Settings, changes it, and the server allows one change per 7 days;
// - the server decides: when two devices race, whatever it stored wins and both adopt it;
// - a failure never blocks learning: the state is "unavailable" and the next launch tries again.
// Same module as englishflow-mobile/src/features/time-zone (keep them in step).
import { parseTimeZone } from "@/lib/timezone";

export type StoredZone = { timeZone: string; nextChangeAt: string; canChange: boolean };
export type TimeZoneState =
  | { kind: "unavailable" } // the read or write failed, or the RPC isn't deployed: try again later
  | { kind: "none" } // nothing stored and no usable device zone: nothing to do
  | { kind: "stored"; stored: StoredZone; device: string | null; differs: boolean }; // differs: Settings may offer a change
export type ChangeResult = { kind: "changed" | "cooldown" | "unchanged"; stored: StoredZone } | { kind: "failed" };

type Rpc = { rpc(fn: string, args?: Record<string, unknown>): PromiseLike<{ data: unknown; error: unknown }> };

// The device's own zone if it is a valid IANA name; null otherwise (a UTC fallback must never be registered).
export function registrableZone(raw: unknown): string | null {
  return typeof raw === "string" && raw !== "" && parseTimeZone(raw) === raw ? raw : null;
}
export const deviceRegistrableZone = () => registrableZone(Intl.DateTimeFormat().resolvedOptions().timeZone);

const isText = (v: unknown): v is string => typeof v === "string" && v.length > 0;

// my_time_zone(): null = nothing stored; undefined = not the expected shape.
export function parseStored(v: unknown): StoredZone | null | undefined {
  if (v === null) return null;
  const r = v as { time_zone?: unknown; next_change_at?: unknown; can_change?: unknown } | undefined;
  if (!r || !isText(r.time_zone) || !isText(r.next_change_at) || typeof r.can_change !== "boolean") return undefined;
  return { timeZone: r.time_zone, nextChangeAt: r.next_change_at, canChange: r.can_change };
}

// set_my_time_zone() → {status, time_zone, next_change_at}; the stored zone whatever the status.
function parseSet(v: unknown, now: Date): { status: "set" | "cooldown" | "unchanged"; stored: StoredZone } | null {
  const r = v as { status?: unknown; time_zone?: unknown; next_change_at?: unknown } | undefined;
  if (!r || !["set", "cooldown", "unchanged"].includes(r.status as string) || !isText(r.time_zone) || !isText(r.next_change_at)) return null;
  const next = Date.parse(r.next_change_at);
  if (Number.isNaN(next)) return null;
  return { status: r.status as "set" | "cooldown" | "unchanged", stored: { timeZone: r.time_zone, nextChangeAt: r.next_change_at, canChange: next <= now.getTime() } };
}

async function call(client: Rpc, fn: string, args?: Record<string, unknown>) {
  try {
    const { data, error } = await client.rpc(fn, args);
    return error ? null : { data };
  } catch {
    return null; // offline
  }
}

// On sign-in / app start: read first, register only when nothing is stored. Safe to call on every launch.
export async function ensureTimeZone(client: Rpc, device: string | null, now = new Date()): Promise<TimeZoneState> {
  const read = await call(client, "my_time_zone");
  if (!read) return { kind: "unavailable" };
  let stored = parseStored(read.data);
  if (stored === undefined) return { kind: "unavailable" };
  if (stored === null) {
    if (!device) return { kind: "none" };
    const set = await call(client, "set_my_time_zone", { p_tz: device });
    const r = set && parseSet(set.data, now);
    if (!r) return { kind: "unavailable" };
    stored = r.stored; // 'set', or 'cooldown' when another device registered first: the server's zone wins
  }
  return { kind: "stored", stored, device, differs: device !== null && device !== stored.timeZone };
}

// The automatic first registration, at most once per account and app session:
// - calls while one is in flight (re-renders, Strict Mode, a quick resume) share it: no duplicate RPCs;
// - once it settled (a zone is stored, or there is nothing to register), later calls don't touch the server again;
// - after "unavailable" (offline, an error), the next call (a later launch or resume) tries again;
// - another account (switch, sign-out then sign-in) starts over, and a result for the previous account is dropped.
export function createRegistrar(run: (userId: string) => Promise<TimeZoneState>) {
  let entry: { userId: string; promise: Promise<TimeZoneState>; settled: TimeZoneState | null } | null = null;
  return {
    ensure(userId: string): Promise<TimeZoneState> {
      if (entry?.userId === userId && entry.settled?.kind !== "unavailable") return entry.promise;
      const mine: { userId: string; promise: Promise<TimeZoneState>; settled: TimeZoneState | null } = { userId, promise: Promise.resolve({ kind: "unavailable" }), settled: null };
      mine.promise = run(userId)
        .catch((): TimeZoneState => ({ kind: "unavailable" }))
        .then((state) => {
          mine.settled = state;
          return state;
        });
      entry = mine;
      return mine.promise;
    },
    // Sign-out: forget the account, so nothing carries over to the next one.
    reset() {
      entry = null;
    },
  };
}

// Only after the learner confirms in Settings.
export async function changeTimeZone(client: Rpc, zone: string, now = new Date()): Promise<ChangeResult> {
  if (!registrableZone(zone)) return { kind: "failed" };
  const set = await call(client, "set_my_time_zone", { p_tz: zone });
  const r = set && parseSet(set.data, now);
  if (!r) return { kind: "failed" };
  return { kind: r.status === "set" ? "changed" : r.status, stored: r.stored };
}
