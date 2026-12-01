// Statistics as pure rules, ported from the web app (english-app:
// features/learning/statistics.ts, stats.ts streakDays, leitner/xp.ts
// learnerLevel, learning/queries.ts getStatistics / getWords*). Days are UTC
// "YYYY-MM-DD" days, exactly as the database buckets them (my_statistics
// groups events by `created_at at time zone 'utc'` and returns its own today).

type Row = Record<string, unknown>;

export const addDays = (day: string, days: number) => {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
};

export type DayActivity = { day: string; remembered: number; forgot: number; xp: number };
export type LevelAccuracy = { level: string; remembered: number; forgot: number };
export type Statistics = {
  today: string;
  days: DayActivity[]; // sorted, only days with at least one event
  hoursUtc: number[]; // 24 counts, index = UTC hour
  levels: LevelAccuracy[];
  mastery: { count: number; avgDays: number | null };
};

// my_statistics() → Statistics (web getStatistics).
export function parseStatistics(data: unknown, fallbackToday: string): Statistics {
  const raw = (data ?? {}) as { today?: string; days?: Row[]; hours?: Row[]; levels?: Row[]; mastery?: { count?: number; avg_days?: number | string | null } };
  const hoursUtc = Array<number>(24).fill(0);
  for (const row of raw.hours ?? []) {
    const h = Number(row.hour);
    if (h >= 0 && h < 24) hoursUtc[h] = Number(row.reviews);
  }
  return {
    today: raw.today ? String(raw.today) : fallbackToday,
    days: (raw.days ?? []).map((r) => ({ day: String(r.day), remembered: Number(r.remembered), forgot: Number(r.forgot), xp: Number(r.xp) })),
    hoursUtc,
    levels: (raw.levels ?? []).map((r) => ({ level: String(r.level), remembered: Number(r.remembered), forgot: Number(r.forgot) })),
    mastery: {
      count: Number(raw.mastery?.count ?? 0),
      // numeric arrives as a number or a string; null when nothing was mastered.
      avgDays: raw.mastery?.avg_days == null ? null : Number(raw.mastery.avg_days),
    },
  };
}

// my_words_by_level / _type / _topic rows (web getWordsBy*).
export type WordGroup = { key: string; dictionary: number; known: number; mastered: number; learning: number };
export function parseWordGroups(data: unknown, keyField: "level" | "type" | "topic"): WordGroup[] {
  return ((data as Row[] | null) ?? []).map((r) => ({
    key: String(r[keyField] ?? ""),
    dictionary: Number(r.dictionary ?? 0),
    known: Number(r.known ?? 0),
    mastered: Number(r.mastered ?? 0),
    learning: Number(r.learning ?? 0),
  }));
}
export const groupTotal = (g: WordGroup) => g.known + g.mastered + g.learning;

export const reviewsOf = (d: { remembered: number; forgot: number }) => d.remembered + d.forgot;
export const accuracyOf = (d: { remembered: number; forgot: number }): number | null => (reviewsOf(d) > 0 ? d.remembered / reviewsOf(d) : null);

export function daysBetween(a: string, b: string): number {
  return Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);
}

export type Streak = { length: number; start: string; end: string };

// Longest run of consecutive days (any order, duplicates ok); the earlier run on a tie.
export function longestStreak(days: Iterable<string>): Streak | null {
  const sorted = [...new Set(days)].sort();
  let best: Streak | null = null;
  let start = sorted[0];
  for (let i = 0; i < sorted.length; i++) {
    const end = sorted[i];
    if (i > 0 && daysBetween(sorted[i - 1], end) !== 1) start = end;
    const length = daysBetween(start, end) + 1;
    if (!best || length > best.length) best = { length, start, end };
  }
  return best;
}

// Days in a row with activity, ending today, or yesterday when today has none yet (web streakDays).
export function currentStreak(activityDays: Iterable<string>, today: string): number {
  const days = new Set(activityDays);
  let cursor = days.has(today) ? today : addDays(today, -1);
  let streak = 0;
  while (days.has(cursor)) {
    streak++;
    cursor = addDays(cursor, -1);
  }
  return streak;
}

// The streak Stats and Profile both show: practice days plus frozen days
// (from the shared use_streak_freezes answer), ending today or yesterday.
export const learnerStreak = (activeDays: readonly string[], frozenDays: readonly string[], today: string) => currentStreak([...activeDays, ...frozenDays], today);

export const PERFECT_DAY_MIN = 5;

export type ActivitySummary = {
  reviews: number;
  remembered: number;
  forgot: number;
  accuracy: number | null;
  activeDays: number;
  bestDay: DayActivity | null;
  perfectDays: number;
  avgReviewsPerActiveDay: number;
  firstDay: string | null;
};

export function activitySummary(days: DayActivity[]): ActivitySummary {
  let remembered = 0;
  let forgot = 0;
  let bestDay: DayActivity | null = null;
  let perfectDays = 0;
  let reviewDays = 0;
  for (const day of days) {
    remembered += day.remembered;
    forgot += day.forgot;
    const reviews = reviewsOf(day);
    if (reviews > 0) reviewDays++;
    if (reviews >= PERFECT_DAY_MIN && day.forgot === 0) perfectDays++;
    if (reviews > 0 && (!bestDay || reviews > reviewsOf(bestDay))) bestDay = day;
  }
  const reviews = remembered + forgot;
  return {
    reviews,
    remembered,
    forgot,
    accuracy: accuracyOf({ remembered, forgot }),
    activeDays: days.length,
    bestDay,
    perfectDays,
    avgReviewsPerActiveDay: reviewDays > 0 ? Math.round(reviews / reviewDays) : 0,
    firstDay: days.length > 0 ? days.reduce((min, d) => (d.day < min ? d.day : min), days[0].day) : null,
  };
}

// The last n days ending today, oldest first, zeros where nothing happened.
export function lastNDays(days: DayActivity[], today: string, n: number): DayActivity[] {
  const byDay = new Map(days.map((d) => [d.day, d]));
  return Array.from({ length: n }, (_, i) => {
    const day = addDays(today, i - n + 1);
    return byDay.get(day) ?? { day, remembered: 0, forgot: 0, xp: 0 };
  });
}

// Accuracy over the last `window` days vs the `window` days before them.
export function accuracyTrend(days: DayActivity[], today: string, window = 30) {
  const sum = (list: DayActivity[]) =>
    accuracyOf(list.reduce((acc, d) => ({ remembered: acc.remembered + d.remembered, forgot: acc.forgot + d.forgot }), { remembered: 0, forgot: 0 }));
  const both = lastNDays(days, today, window * 2);
  return { previous: sum(both.slice(0, window)), current: sum(both.slice(window)) };
}

// Web reviewsTrend(): reviews over the last `window` days vs the `window` days before them.
export function reviewsTrend(days: DayActivity[], today: string, window = 30) {
  const both = lastNDays(days, today, window * 2);
  const sum = (list: DayActivity[]) => list.reduce((n, d) => n + reviewsOf(d), 0);
  return { previous: sum(both.slice(0, window)), current: sum(both.slice(window)) };
}

// Reviews per weekday, Monday first.
export function weekdayTotals(days: DayActivity[]): number[] {
  const totals = Array<number>(7).fill(0);
  for (const d of days) totals[(new Date(`${d.day}T00:00:00Z`).getUTCDay() + 6) % 7] += reviewsOf(d);
  return totals;
}

export type HeatCell = { day: string; reviews: number } | null;

// Calendar columns (weeks, Monday first) up to today; days after today are null.
export function heatmapWeeks(days: DayActivity[], today: string, weeks = 53): HeatCell[][] {
  const byDay = new Map(days.map((d) => [d.day, reviewsOf(d)]));
  const weekday = (new Date(`${today}T00:00:00Z`).getUTCDay() + 6) % 7;
  const firstMonday = addDays(today, -weekday - (weeks - 1) * 7);
  return Array.from({ length: weeks }, (_, w) =>
    Array.from({ length: 7 }, (_, d) => {
      const day = addDays(firstMonday, w * 7 + d);
      return day > today ? null : { day, reviews: byDay.get(day) ?? 0 };
    }),
  );
}

// 0 = nothing, 1–4 = quarters of the busiest day.
export function intensity(reviews: number, max: number): 0 | 1 | 2 | 3 | 4 {
  if (reviews <= 0 || max <= 0) return 0;
  return Math.min(4, Math.ceil((reviews / max) * 4)) as 1 | 2 | 3 | 4;
}

// UTC hour counts → the viewer's local hours (offsetMinutes = local - UTC);
// half-hour zones round to the nearest hour, as on the web.
export function shiftHours(hoursUtc: number[], offsetMinutes: number): number[] {
  const shift = Math.round(offsetMinutes / 60);
  return Array.from({ length: 24 }, (_, local) => hoursUtc[(((local - shift) % 24) + 24) % 24] ?? 0);
}

// Index of the largest value (the first on a tie), or -1 if all are zero.
export function peakIndex(values: number[]): number {
  let best = -1;
  values.forEach((v, i) => {
    if (v > 0 && (best === -1 || v > values[best])) best = i;
  });
  return best;
}

// Learner level from total XP (web xpForLevel / learnerLevel).
export const xpForLevel = (level: number) => Math.round(100 * (level - 1) ** 1.5);
export function learnerLevel(totalXp: number) {
  const xp = Math.max(0, Math.floor(Number.isFinite(totalXp) ? totalXp : 0));
  let level = 1;
  while (xpForLevel(level + 1) <= xp) level++;
  const start = xpForLevel(level);
  return { level, xpIntoLevel: xp - start, xpForNextLevel: xpForLevel(level + 1) - start };
}

// The activity chart's ranges (the web shows 30 days; the app lets you pick).
export const RANGES = [7, 30, 90] as const;
export type Range = (typeof RANGES)[number];

// Where the learner's words sit now (from my_learning_summary), for the box distribution.
export type Distribution = { perBox: Record<number, number>; queued: number; known: number };
export function distributionParts(d: Distribution) {
  const parts = [
    ...[1, 2, 3, 4, 5].map((box) => ({ key: `box${box}`, label: `Box ${box}`, value: d.perBox[box] ?? 0 })),
    { key: "queued", label: "Waiting", value: d.queued },
    { key: "known", label: "Known", value: d.known },
  ];
  const total = parts.reduce((s, p) => s + p.value, 0);
  return { parts, total };
}
