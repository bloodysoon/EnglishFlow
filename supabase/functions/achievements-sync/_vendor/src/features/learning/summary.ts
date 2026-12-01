// The Learn dashboard's numbers. Business rules are ported from the web app
// (english-app/src/features/leitner/boxes.ts and features/learning/stats.ts);
// keep them in step. Pure, no React Native imports, so Node tests it directly.

// The Leitner schedule (web LEITNER_BOXES): interval in days, label.
export const LEITNER_BOXES = [
  { box: 1, intervalDays: 1, label: "New words" },
  { box: 2, intervalDays: 3, label: "Getting there" },
  { box: 3, intervalDays: 7, label: "Sticking" },
  { box: 4, intervalDays: 14, label: "Almost yours" },
  { box: 5, intervalDays: 30, label: "Mastered" },
] as const;

export const LAST_BOX = LEITNER_BOXES[LEITNER_BOXES.length - 1].box;

// Web formatReviewInterval: "every day", "every 3 days", "every week", "every 2 weeks", "every month".
export function formatReviewInterval(days: number): string {
  if (days === 1) return "every day";
  if (days === 30) return "every month";
  if (days % 7 === 0) return days === 7 ? "every week" : `every ${days / 7} weeks`;
  return `every ${days} days`;
}

// Dates are UTC days ("YYYY-MM-DD"), the days the database uses (current_date).
export const utcDay = (date: Date = new Date()) => date.toISOString().slice(0, 10);

// One grouped row of my_learning_summary().words.
export type UserWordRow = {
  box: number;
  due_on: string | null; // null = still waiting in the queue, in no box yet
  introduced_on: string | null;
  known?: boolean; // marked "I know it": outside the queue and the boxes
  count?: number; // rows arrive grouped; 1 if missing
};

export type LearningSummary = {
  today: string;
  total: number; // words in learning: in a box or waiting
  dueToday: number;
  queued: number;
  known: number;
  introducedToday: number;
  mastered: number;
  perBox: Record<number, number>;
  nextDueOn: string | null; // earliest day after today with reviews
};

// Web learningStats(), unchanged in behaviour.
export function learningStats(rows: UserWordRow[], today: string): LearningSummary {
  const perBox = Object.fromEntries(LEITNER_BOXES.map(({ box }) => [box, 0])) as Record<number, number>;
  let total = 0, dueToday = 0, queued = 0, known = 0, introducedToday = 0, mastered = 0;
  let nextDueOn: string | null = null;

  for (const row of rows) {
    const n = row.count ?? 1;
    if (row.known) {
      known += n;
      continue;
    }
    total += n;
    if (row.due_on === null) {
      queued += n;
      continue;
    }
    perBox[row.box] = (perBox[row.box] ?? 0) + n;
    if (row.box === LAST_BOX) mastered += n;
    if (row.introduced_on === today) introducedToday += n;
    if (row.due_on <= today) dueToday += n;
    else if (nextDueOn === null || row.due_on < nextDueOn) nextDueOn = row.due_on;
  }

  return { today, total, dueToday, queued, known, introducedToday, mastered, perBox, nextDueOn };
}

// Web dueForecast(): words due on each of the next `n` days; index 0 is
// today with overdue words. Queued and known words have no due day.
export function dueForecast(rows: UserWordRow[], today: string, n = 7): number[] {
  const counts = Array<number>(n).fill(0);
  const start = Date.parse(`${today}T00:00:00Z`);
  for (const row of rows) {
    if (row.known || row.due_on === null) continue;
    const i = Math.max(0, Math.round((Date.parse(`${row.due_on}T00:00:00Z`) - start) / 86_400_000));
    if (i < n) counts[i] += row.count ?? 1;
  }
  return counts;
}

// my_learning_summary() returns jsonb; a missing field reads as empty.
export function parseSummary(data: unknown, fallbackToday = utcDay()): LearningSummary {
  const raw = (data ?? {}) as { words?: UserWordRow[] | null; today?: string | null };
  return learningStats(Array.isArray(raw.words) ? raw.words : [], raw.today ? String(raw.today) : fallbackToday);
}

// Nothing in learning and nothing marked known: the first-run state.
export const isEmpty = (s: LearningSummary) => s.total === 0 && s.known === 0;

export type LoadFailure = "offline" | "failed";
export type LoadResult = { ok: true; summary: LearningSummary } | { ok: false; failure: LoadFailure };

type RpcResult = { data: unknown; error: unknown; status: number };
type RpcClient = { rpc: (fn: "my_learning_summary") => PromiseLike<RpcResult> };

// One read-only RPC (security invoker, so RLS applies): grouped counts per
// box/day, not every word. postgrest-js reports a failed fetch as status 0.
// The web overview also calls use_streak_freezes; in the app that runs once
// per day app-wide (streak-freezes.ts), not from this dashboard.
export async function fetchLearningSummary(client: RpcClient): Promise<LoadResult> {
  try {
    const { data, error, status } = await client.rpc("my_learning_summary");
    if (error) return { ok: false, failure: status === 0 ? "offline" : "failed" };
    return { ok: true, summary: parseSummary(data) };
  } catch {
    return { ok: false, failure: "offline" };
  }
}

// Calls made while one is running share it, so focus + pull-to-refresh
// never send the same request twice.
export function singleFlight<T>(run: () => Promise<T>): () => Promise<T> {
  let pending: Promise<T> | null = null;
  return () => (pending ??= run().finally(() => (pending = null)));
}

// A due day as the learner reads it: weekday, day and month in their own
// locale (undefined = the device's). Due days are UTC days, as the database
// and the web treat them, so the date is formatted in UTC: "26 Nov" stays
// 26 Nov whatever the device's time zone.
export const formatDay = (day: string, locale?: string) =>
  new Intl.DateTimeFormat(locale, { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(`${day}T00:00:00Z`));

const isUtcDay = (v: unknown): v is string => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(`${v}T00:00:00Z`));

// What the Review spot on Learn says, from the server's numbers:
// - due: words are due today (server day) — never "all caught up" then;
// - first: no words at all yet;
// - caughtUp: nothing due; `next` only when it's a real day after both the
//   server's today and the device's own UTC day, so a summary loaded before
//   midnight never promises a day that has already come;
// - stale: the next day has already arrived on this device, so the numbers
//   are old: say nothing about dates and re-read.
export type ReviewState = { kind: "due"; count: number } | { kind: "first" } | { kind: "caughtUp"; next: string | null } | { kind: "stale" };

export function reviewState(s: LearningSummary, deviceDay: string = utcDay()): ReviewState {
  if (s.dueToday > 0) return { kind: "due", count: s.dueToday };
  if (isEmpty(s)) return { kind: "first" };
  if (!isUtcDay(s.nextDueOn)) return { kind: "caughtUp", next: null };
  const latestToday = isUtcDay(s.today) && s.today > deviceDay ? s.today : deviceDay;
  if (s.nextDueOn <= latestToday) return { kind: "stale" };
  return { kind: "caughtUp", next: s.nextDueOn };
}

export const plural = (n: number, one: string, other: string) => `${n} ${n === 1 ? one : other}`;
