// Achievements as pure rules, ported unchanged from the web app
// (english-app: features/achievements/achievements.ts, queries.ts
// getMyAchievements / getExtras / getBadgeRarity, rewards/challenges.ts,
// rewards/goals.ts, rewards/levels.ts medalForTier, writing/history.ts
// tenseCoverage). Nothing is stored or written: every unlock is derived from
// data the learner already has, exactly as on the web. Days are UTC
// "YYYY-MM-DD", as my_statistics buckets them.
//
// Known limit (same as the web): every input comes from the learner's own
// rows and is computed on the device, so the result is trustworthy for the
// learner's own screen only. Nothing here may be published as proof
// (public_stats, showcase, rarity) without a server-side computation.

import { activitySummary, daysBetween, learnerLevel, longestStreak, parseStatistics, PERFECT_DAY_MIN, reviewsOf, type DayActivity, type LevelAccuracy } from "../statistics/statistics.ts";
import { parseSummary } from "../learning/summary.ts";

// Web TENSES.length (writing/tenses.ts): the twelve English tenses.
export const TENSE_COUNT = 12;

// Web TOPICS (dictionary/topics.ts), in the same order; the database checks against this list.
export const TOPICS = [
  "sport", "travel", "food", "work", "education", "health", "body", "home", "family", "clothes", "nature",
  "animals", "city", "shopping", "money", "technology", "media", "arts", "science", "business", "feelings", "time",
] as const;
export type Topic = (typeof TOPICS)[number];

// Milestone tracks (catalog v2): each target reached is one level, 7 levels each. A level already recorded on an
// account keeps its target (reviews 10/100, words 10/50/100, known 10/50/100, xp 100/1k, level 5/10, bestDay 20,
// activeDays 7); the rest are balanced. Former badges are levels now: Mythic/Legend (level 75/100), Unstoppable /
// Two-year flame (streak 500/730), Devoted/Thousand days (active days 500/1000), First sentence (sentences 1),
// Flawless/Perfect fifty (flawless day 20/50), Unbroken (clean run 100), Specialist/Expert (topic badges 5/11),
// Word tamer/Tamer (hard words 1/10).
export const TRACKS = {
  streak: [3, 7, 30, 100, 365, 500, 730],
  reviews: [10, 100, 500, 1_000, 2_500, 5_000, 10_000],
  mastered: [1, 10, 50, 100, 250, 500, 1_000],
  words: [10, 50, 100, 250, 500, 1_000, 2_000],
  known: [10, 50, 100, 250, 500, 1_000, 2_000],
  xp: [100, 1_000, 2_500, 5_000, 10_000, 25_000, 50_000],
  level: [5, 10, 20, 35, 50, 75, 100],
  perfectDays: [1, 5, 10, 30, 60, 100, 365],
  bestDay: [20, 50, 100, 150, 200, 300, 500],
  activeDays: [7, 30, 100, 365, 500, 730, 1_000],
  sentences: [1, 10, 50, 100, 250, 500, 1_000],
  cleanSentences: [5, 10, 25, 50, 100, 250, 500],
  tensesUsed: [2, 3, 4, 6, 8, 10, TENSE_COUNT],
  flawlessDay: [10, 20, 30, 50, 75, 100, 150],
  cleanRun: [10, 50, 100, 200, 300, 500, 1_000],
  tamer: [1, 3, 5, 10, 20, 30, 50],
  specialist: [1, 3, 5, 8, 11, 16, 22],
} as const satisfies Record<string, readonly number[]>;

export type TrackId = keyof typeof TRACKS;
export const TRACK_IDS = Object.keys(TRACKS) as TrackId[];

export type TrackProgress = {
  id: TrackId;
  value: number;
  targets: readonly number[];
  tier: number; // targets reached
  next: number | null; // null once every target is reached
  toNext: number; // share of the way from the previous target to the next, 0–1
};

export function trackProgress(id: TrackId, value: number): TrackProgress {
  const targets = TRACKS[id];
  const tier = targets.filter((t) => value >= t).length;
  const next = targets[tier] ?? null;
  const previous = tier > 0 ? targets[tier - 1] : 0;
  const toNext = next === null ? 1 : Math.max(0, Math.min(1, (value - previous) / (next - previous)));
  return { id, value, targets, tier, next, toNext };
}

// Medals, shared by avatar frames (profile.ts) and milestone tiers.
export const MEDALS = ["bronze", "silver", "gold", "platinum", "diamond"] as const;
export type Medal = (typeof MEDALS)[number];

// The n-th level of a milestone (1-based) earns the n-th medal; past the last it stays diamond.
export function medalForTier(tier: number): Medal | null {
  return tier < 1 ? null : MEDALS[Math.min(tier, MEDALS.length) - 1];
}

export const BADGE_IDS = [
  "firstStep", "comeback", "weekendWarrior", "sharpshooter", "allLevels", "advanced", "fullHouse",
  "perfectWeek", "tenseMaster",
  // Secret: hidden until earned.
  "nightOwl", "earlyBird", "cleanSweep", "phoenix",
] as const;
export type BadgeId = (typeof BADGE_IDS)[number];
export const SECRET_BADGES: ReadonlySet<BadgeId> = new Set(["nightOwl", "earlyBird", "cleanSweep", "phoenix"]);

export const SHARPSHOOTER = { accuracy: 0.9, minReviews: 100 };
export const ADVANCED_MIN = 100;
export const COMEBACK_GAP = 7;
export const PERFECT_WEEK = 7;
export const CLEAN_SWEEP = 30;
export const PHOENIX_FALLS = 3;
export const TOPIC_MASTERY = 20; // words of one topic in box 5
const CEFR = ["A1", "A2", "B1", "B2", "C1", "C2"];

// English names and descriptions (web i18n en.ts badgeList), thresholds filled from the rules.
export const BADGE_NAMES: Record<BadgeId, string> = {
  firstStep: "First step",
  comeback: "Comeback",
  weekendWarrior: "Weekend warrior",
  sharpshooter: "Sharpshooter",
  allLevels: "Explorer",
  advanced: "Advanced",
  fullHouse: "Full house",
  perfectWeek: "Perfect week",
  tenseMaster: "Tense master",
  nightOwl: "Night owl",
  earlyBird: "Early bird",
  cleanSweep: "Clean sweep",
  phoenix: "Phoenix",
};
export const BADGE_DESCRIPTIONS: Record<BadgeId, string> = {
  firstStep: "Do your first review.",
  comeback: `Return to learning after more than ${COMEBACK_GAP} days away.`,
  weekendWarrior: "Review on a Saturday and the Sunday right after.",
  sharpshooter: `Keep ${SHARPSHOOTER.accuracy * 100}% accuracy over at least ${SHARPSHOOTER.minReviews} reviews.`,
  allLevels: "Review words of every level, from A1 to C2.",
  advanced: `Do ${ADVANCED_MIN} reviews of C1 and C2 words.`,
  fullHouse: "Have words in all five boxes at the same time.",
  perfectWeek: `Have ${PERFECT_WEEK} perfect days in a row: no word forgotten.`,
  tenseMaster: `Use one word correctly in all ${TENSE_COUNT} tenses.`,
  nightOwl: "Review a word between midnight and 5 am.",
  earlyBird: "Review a word before 7 am.",
  cleanSweep: `Remember ${CLEAN_SWEEP} words in a row without forgetting one.`,
  phoenix: `Master a word you forgot ${PHOENIX_FALLS} times or more.`,
};

// What a badge shows: an unearned secret one keeps its name, rule and rarity hidden.
export const SECRET_LABEL = { name: "Secret badge", description: "Keep learning to find out." } as const;
export function badgeLabel(id: BadgeId, earned: boolean): { hidden: boolean; name: string; description: string } {
  const hidden = !earned && SECRET_BADGES.has(id);
  return hidden ? { hidden, ...SECRET_LABEL } : { hidden, name: BADGE_NAMES[id], description: BADGE_DESCRIPTIONS[id] };
}

export type AchievementInput = {
  days: DayActivity[];
  levels: LevelAccuracy[];
  perBox: Record<number, number>;
  hardWords: { box: number }[]; // my_hard_words, first HARD_WORDS_LIMIT
  longestStreak: number; // frozen days included
  reviews: number;
  accuracy: number | null;
  mastered: number;
  words: number;
  known: number;
  xp: number;
  level: number;
  perfectDays: number;
  bestDay: number;
  activeDays: number;
  sentences: number;
  cleanSentences: number;
  tensesUsed: number; // distinct tenses with a clean sentence
  wordTenses: number; // the most such tenses on any one word
  nightReviews: number; // 00:00–04:59, learner's time zone
  earlyReviews: number; // 05:00–06:59
  longestCleanRun: number;
  phoenixWords: number;
  topicMastered: Partial<Record<Topic, number>>;
};

// Practised again after more than COMEBACK_GAP days away.
export function hasComeback(days: string[]): boolean {
  const sorted = [...days].sort();
  return sorted.some((day, i) => i > 0 && daysBetween(sorted[i - 1], day) > COMEBACK_GAP);
}

// Practised on a (UTC) Saturday and the Sunday right after it.
export function hasFullWeekend(days: string[]): boolean {
  const set = new Set(days);
  return days.some((day) => {
    const date = new Date(`${day}T00:00:00Z`);
    if (date.getUTCDay() !== 6) return false;
    date.setUTCDate(date.getUTCDate() + 1);
    return set.has(date.toISOString().slice(0, 10));
  });
}

// Longest run of perfect days (frozen days never count).
const perfectRun = (days: DayActivity[]) =>
  longestStreak(days.filter((d) => reviewsOf(d) >= PERFECT_DAY_MIN && d.forgot === 0).map((d) => d.day))?.length ?? 0;
const reviewedLevels = (levels: LevelAccuracy[]) => new Set(levels.filter((l) => reviewsOf(l) > 0).map((l) => l.level));
const advancedReviews = (levels: LevelAccuracy[]) =>
  levels.filter((l) => l.level === "C1" || l.level === "C2").reduce((sum, l) => sum + reviewsOf(l), 0);

export function badges(input: AchievementInput): Record<BadgeId, boolean> {
  const reviewDays = input.days.filter((d) => reviewsOf(d) > 0).map((d) => d.day);
  const levels = reviewedLevels(input.levels);
  return {
    firstStep: input.reviews > 0,
    comeback: hasComeback(reviewDays),
    weekendWarrior: hasFullWeekend(reviewDays),
    sharpshooter: input.reviews >= SHARPSHOOTER.minReviews && (input.accuracy ?? 0) >= SHARPSHOOTER.accuracy,
    allLevels: CEFR.every((level) => levels.has(level)),
    advanced: advancedReviews(input.levels) >= ADVANCED_MIN,
    fullHouse: [1, 2, 3, 4, 5].every((box) => (input.perBox[box] ?? 0) > 0),
    perfectWeek: perfectRun(input.days) >= PERFECT_WEEK,
    tenseMaster: input.wordTenses >= TENSE_COUNT,
    nightOwl: input.nightReviews > 0,
    earlyBird: input.earlyReviews > 0,
    cleanSweep: input.longestCleanRun >= CLEAN_SWEEP,
    phoenix: input.phoenixWords > 0,
  };
}

// Mobile-only (the web shows no badge progress): how far a counted badge
// has come, from the same inputs and thresholds. null where the rule is not
// one count (comeback, weekend, sharpshooter's two conditions, hard words)
// and for an unearned secret badge, which must not leak its rule.
export function badgeProgress(input: AchievementInput, id: BadgeId, earned: boolean): { value: number; target: number } | null {
  if (!earned && SECRET_BADGES.has(id)) return null;
  const counts: Partial<Record<BadgeId, [number, number]>> = {
    firstStep: [input.reviews, 1],
    allLevels: [CEFR.filter((l) => reviewedLevels(input.levels).has(l)).length, CEFR.length],
    advanced: [advancedReviews(input.levels), ADVANCED_MIN],
    fullHouse: [[1, 2, 3, 4, 5].filter((box) => (input.perBox[box] ?? 0) > 0).length, 5],
    perfectWeek: [perfectRun(input.days), PERFECT_WEEK],
    tenseMaster: [input.wordTenses, TENSE_COUNT],
    nightOwl: [input.nightReviews, 1],
    earlyBird: [input.earlyReviews, 1],
    cleanSweep: [input.longestCleanRun, CLEAN_SWEEP],
    phoenix: [input.phoenixWords, 1],
  };
  const pair = counts[id];
  return pair ? { value: Math.min(pair[0], pair[1]), target: pair[1] } : null;
}

export type Achievements = {
  tracks: TrackProgress[];
  badges: Record<BadgeId, boolean>;
  topics: { id: Topic; mastered: number; earned: boolean }[];
  unlocked: number;
  total: number; // 63 milestone levels + 16 badges + 22 topics = 101
};

// What each track counts.
export function trackValues(input: AchievementInput): Record<TrackId, number> {
  return {
    streak: input.longestStreak,
    reviews: input.reviews,
    mastered: input.mastered,
    words: input.words,
    known: input.known,
    xp: input.xp,
    level: input.level,
    perfectDays: input.perfectDays,
    bestDay: input.bestDay,
    activeDays: input.activeDays,
    sentences: input.sentences,
    cleanSentences: input.cleanSentences,
    tensesUsed: input.tensesUsed,
    // The most words remembered on one day without forgetting any.
    flawlessDay: Math.max(0, ...input.days.filter((d) => d.forgot === 0).map((d) => d.remembered)),
    cleanRun: input.longestCleanRun,
    // Of the learner's hardest words, how many are in box 5.
    tamer: input.hardWords.filter((w) => w.box === 5).length,
    // Topic badges earned.
    specialist: TOPICS.filter((t) => (input.topicMastered[t] ?? 0) >= TOPIC_MASTERY).length,
  };
}

export function achievements(input: AchievementInput): Achievements {
  const values = trackValues(input);
  const tracks = TRACK_IDS.map((id) => trackProgress(id, values[id]));
  const earned = badges(input);
  const topics = TOPICS.map((id) => {
    const mastered = input.topicMastered[id] ?? 0;
    return { id, mastered, earned: mastered >= TOPIC_MASTERY };
  });
  const unlocked =
    tracks.reduce((sum, t) => sum + t.tier, 0) + BADGE_IDS.filter((id) => earned[id]).length + topics.filter((t) => t.earned).length;
  const total = tracks.reduce((sum, t) => sum + t.targets.length, 0) + BADGE_IDS.length + TOPICS.length;
  return { tracks, badges: earned, topics, unlocked, total };
}

// Earned badges first, each group in the defined order (web achievements page).
export const badgeOrder = (earned: Record<BadgeId, boolean>) => [...BADGE_IDS].sort((x, y) => Number(earned[y]) - Number(earned[x]));

// The milestones closest to their next level, only those already started.
export function closestGoals(tracks: TrackProgress[], count = 3): TrackProgress[] {
  return tracks
    .filter((t) => t.next !== null && t.value > 0)
    .sort((a, b) => b.toNext - a.toNext)
    .slice(0, count);
}

// ---------------------------------------------------------------------
// Monthly challenge: one per calendar month (UTC), rotating three kinds.
// ---------------------------------------------------------------------

export const CHALLENGE_KINDS = [
  { kind: "reviews", target: 300 },
  { kind: "activeDays", target: 20 },
  { kind: "perfectDays", target: 5 },
] as const;
export type ChallengeKind = (typeof CHALLENGE_KINDS)[number]["kind"];
export type Challenge = { month: string; kind: ChallengeKind; target: number; value: number; done: boolean };

// "2026-11" → that month's kind.
export function challengeFor(month: string): { kind: ChallengeKind; target: number } {
  const [year, m] = month.split("-").map(Number);
  return CHALLENGE_KINDS[(year * 12 + m - 1) % CHALLENGE_KINDS.length];
}

function challengeValue(kind: ChallengeKind, days: DayActivity[]): number {
  if (kind === "reviews") return days.reduce((sum, d) => sum + reviewsOf(d), 0);
  if (kind === "activeDays") return days.filter((d) => reviewsOf(d) > 0).length;
  return days.filter((d) => reviewsOf(d) >= PERFECT_DAY_MIN && d.forgot === 0).length;
}

export function challengeProgress(month: string, days: DayActivity[]): Challenge {
  const { kind, target } = challengeFor(month);
  const value = challengeValue(kind, days.filter((d) => d.day.startsWith(month)));
  return { month, kind, target, value, done: value >= target };
}

// The current month and every earlier month with practice, newest first.
export function monthlyChallenges(days: DayActivity[], today: string): { current: Challenge; past: Challenge[] } {
  const current = today.slice(0, 7);
  const months = [...new Set(days.map((d) => d.day.slice(0, 7)))].filter((m) => m < current).sort().reverse();
  return { current: challengeProgress(current, days), past: months.map((m) => challengeProgress(m, days)) };
}

// ---------------------------------------------------------------------
// Rarity: share of learners (with a public snapshot) holding each badge.
// ---------------------------------------------------------------------

export const RARITY_MIN_LEARNERS = 20;

// badge_rarity() → share per badge; null until enough learners for the numbers to mean something.
export function parseRarity(data: unknown): Record<string, number> | null {
  const raw = (data ?? {}) as { total?: unknown; counts?: Record<string, unknown> };
  const total = Number(raw.total ?? 0);
  if (total < RARITY_MIN_LEARNERS) return null;
  return Object.fromEntries(Object.entries(raw.counts ?? {}).map(([id, n]) => [id, Number(n) / total]));
}

// The "{pct}% of learners" text for a badge, or null when it must not show
// (no rarity yet, or an unearned secret badge). A badge nobody holds is 0%.
export function rarityPercent(rarity: Record<string, number> | null, id: BadgeId, earned: boolean): string | null {
  if (!rarity || (!earned && SECRET_BADGES.has(id))) return null;
  const share = rarity[id] ?? 0;
  return share < 0.01 ? "<1" : String(Math.round(share * 100));
}

// ---------------------------------------------------------------------
// Data contract for the future loader (no Supabase calls here).
// ---------------------------------------------------------------------

// my_hard_words(p_limit, p_offset 0): the web reads only the 50 hardest.
export const HARD_WORDS_LIMIT = 50;
// practice_sentences tense rows: the web reads at most the API row cap.
export const SENTENCE_ROW_CAP = 1000;

// Distinct tenses overall, and the most tenses on a single word.
export function tenseCoverage(rows: { word_id: string; tense: string | null }[]): { tensesUsed: number; wordTenses: number } {
  const overall = new Set<string>();
  const perWord = new Map<string, Set<string>>();
  for (const { word_id, tense } of rows) {
    if (!tense) continue;
    overall.add(tense);
    perWord.set(word_id, (perWord.get(word_id) ?? new Set()).add(tense));
  }
  return { tensesUsed: overall.size, wordTenses: Math.max(0, ...[...perWord.values()].map((set) => set.size)) };
}

// my_achievement_extras(p_tz) → the secret and topic inputs. null (an error)
// keeps those badges locked, as on the web.
export function parseExtras(data: unknown): Pick<AchievementInput, "nightReviews" | "earlyReviews" | "longestCleanRun" | "phoenixWords" | "topicMastered"> {
  const raw = (data ?? {}) as Record<string, unknown>;
  const topics = (raw.topics ?? {}) as Record<string, unknown>;
  return {
    nightReviews: Number(raw.night ?? 0),
    earlyReviews: Number(raw.early ?? 0),
    longestCleanRun: Number(raw.clean_run ?? 0),
    phoenixWords: Number(raw.phoenix ?? 0),
    topicMastered: Object.fromEntries(Object.entries(topics).map(([topic, n]) => [topic, Number(n)])),
  };
}

// Everything the loader reads, as the RPCs and queries return it.
export type AchievementSources = {
  statistics: unknown; // my_statistics()
  summary: unknown; // my_learning_summary()
  frozenDays: readonly string[]; // the shared use_streak_freezes answer (never a second call)
  hardWords: unknown; // my_hard_words({ p_limit: HARD_WORDS_LIMIT, p_offset: 0 }) rows
  // practice_sentences: count of all; count with issues = [] and tense_ok null or true;
  // rows (word_id, tense) with issues = [] and tense_ok = true.
  writing: { sentences: number | null; cleanSentences: number | null; tensed: unknown };
  extras: unknown; // my_achievement_extras({ p_tz: device IANA zone }), null on error
};

// Web getMyAchievements' input assembly, unchanged.
export function achievementInput(src: AchievementSources, fallbackToday: string): { input: AchievementInput; today: string } {
  const summaryRaw = (src.summary ?? {}) as { xp_total?: unknown };
  const overview = parseSummary(src.summary, fallbackToday);
  const stats = parseStatistics(src.statistics, overview.today);
  const summary = activitySummary(stats.days);
  const xp = Number(summaryRaw.xp_total ?? 0);
  const hard = (Array.isArray(src.hardWords) ? src.hardWords : []).slice(0, HARD_WORDS_LIMIT) as Record<string, unknown>[];
  const tensed = (Array.isArray(src.writing.tensed) ? src.writing.tensed : []).slice(0, SENTENCE_ROW_CAP) as { word_id: string; tense: string | null }[];
  return {
    today: overview.today,
    input: {
      days: stats.days,
      levels: stats.levels,
      perBox: overview.perBox,
      hardWords: hard.map((row) => ({ box: Number(row.box) })),
      // Frozen days keep a streak alive, so they count here too.
      longestStreak: longestStreak([...stats.days.map((d) => d.day), ...src.frozenDays])?.length ?? 0,
      reviews: summary.reviews,
      accuracy: summary.accuracy,
      mastered: overview.mastered,
      words: overview.total,
      known: overview.known,
      xp,
      level: learnerLevel(xp).level,
      perfectDays: summary.perfectDays,
      bestDay: summary.bestDay ? reviewsOf(summary.bestDay) : 0,
      activeDays: summary.activeDays,
      sentences: src.writing.sentences ?? 0,
      cleanSentences: src.writing.cleanSentences ?? 0,
      ...tenseCoverage(tensed),
      ...parseExtras(src.extras),
    },
  };
}

// ---------------------------------------------------------------------
// English copy (web i18n en.ts achievements, topics), next to the rules.
// ---------------------------------------------------------------------

export const TRACK_LABELS: Record<TrackId, { name: string; goal: string }> = {
  streak: { name: "Streak", goal: "Longest streak, in days" },
  reviews: { name: "Reviewer", goal: "Reviews in total" },
  mastered: { name: "Master", goal: "Words in box 5" },
  words: { name: "Collector", goal: "Words you are learning" },
  known: { name: "Knew it already", goal: "Words marked as known" },
  xp: { name: "XP hunter", goal: "Total XP" },
  level: { name: "Level up", goal: "Learner level" },
  perfectDays: { name: "Perfectionist", goal: "Perfect days" },
  bestDay: { name: "Marathon", goal: "Reviews in a single day" },
  activeDays: { name: "Regular", goal: "Days with practice" },
  sentences: { name: "Writer", goal: "Sentences written" },
  cleanSentences: { name: "Clean copy", goal: "Sentences without mistakes" },
  tensesUsed: { name: "Time traveller", goal: "Tenses used correctly" },
  flawlessDay: { name: "Flawless day", goal: "Words remembered in one day without forgetting any" },
  cleanRun: { name: "Clean run", goal: "Words remembered in a row without forgetting one" },
  tamer: { name: "Tamer", goal: "Of your hardest words, in box 5" },
  specialist: { name: "Specialist", goal: "Topic badges earned" },
};

export const TOPIC_NAMES: Record<Topic, string> = {
  sport: "Sport", travel: "Travel", food: "Food & drink", work: "Work", education: "Education", health: "Health",
  body: "Body", home: "Home", family: "Family", clothes: "Clothes", nature: "Nature", animals: "Animals", city: "City",
  shopping: "Shopping", money: "Money", technology: "Technology", media: "Media", arts: "Arts", science: "Science",
  business: "Business", feelings: "Feelings", time: "Time",
};

export const MEDAL_NAMES: Record<Medal, string> = { bronze: "Bronze", silver: "Silver", gold: "Gold", platinum: "Platinum", diamond: "Diamond" };

// "2026-11" → "November" (UTC, as the challenge months are).
export const monthName = (month: string, format: Intl.DateTimeFormatOptions = { month: "long" }) =>
  new Intl.DateTimeFormat("en", { ...format, timeZone: "UTC" }).format(new Date(`${month}-01T00:00:00Z`));

export function challengeLabel(c: Pick<Challenge, "kind" | "target" | "month">): string {
  const n = c.target.toLocaleString("en");
  const month = monthName(c.month);
  if (c.kind === "reviews") return `Do ${n} reviews in ${month}`;
  if (c.kind === "activeDays") return `Practise on ${n} days in ${month}`;
  return `Have ${n} perfect days in ${month}`;
}

// 1000 → 1k, so seven tier blocks fit on a phone row (web compact()).
export const compactTarget = (n: number) => (n >= 1000 ? `${n / 1000}k` : String(n));
