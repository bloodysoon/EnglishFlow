import {
  daysBetween,
  longestStreak,
  PERFECT_DAY_MIN,
  reviewsOf,
  type DayActivity,
  type LevelAccuracy,
} from "@/features/learning/statistics";
import { TOPICS, type Topic } from "@/features/dictionary/topics";
import { TENSES } from "@/features/writing/tenses";

// Achievements are derived from data we already keep (review log, boxes,
// XP); nothing is stored. shortcut: no unlock dates; store unlocks in a
// table once we want "unlocked on …" or notifications.

// Milestone tracks (catalog v2, the mobile app's canonical rules): each target reached is one level, 7 levels each.
// A level already recorded on an account keeps its target; former badges are levels now (Flawless → flawless day 20,
// First sentence → sentences 1, Word tamer → tamer 1, …).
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
  // Writing practice on word pages.
  sentences: [1, 10, 50, 100, 250, 500, 1_000],
  cleanSentences: [5, 10, 25, 50, 100, 250, 500],
  tensesUsed: [2, 3, 4, 6, 8, 10, TENSES.length],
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
  // Share of the way from the previous target to the next, 0–1.
  toNext: number;
};

export function trackProgress(id: TrackId, value: number): TrackProgress {
  const targets = TRACKS[id];
  const tier = targets.filter((t) => value >= t).length;
  const next = targets[tier] ?? null;
  const previous = tier > 0 ? targets[tier - 1] : 0;
  const toNext = next === null ? 1 : Math.max(0, Math.min(1, (value - previous) / (next - previous)));
  return { id, value, targets, tier, next, toNext };
}

export const BADGE_IDS = [
  "firstStep",
  "comeback",
  "weekendWarrior",
  "sharpshooter",
  "allLevels",
  "advanced",
  "fullHouse",
  "perfectWeek",
  "tenseMaster",
  // Secret: hidden until earned (SECRET_BADGES).
  "nightOwl",
  "earlyBird",
  "cleanSweep",
  "phoenix",
] as const;

export type BadgeId = (typeof BADGE_IDS)[number];

export const SECRET_BADGES: ReadonlySet<BadgeId> = new Set(["nightOwl", "earlyBird", "cleanSweep", "phoenix"]);

export const SHARPSHOOTER = { accuracy: 0.9, minReviews: 100 };
export const ADVANCED_MIN = 100;
export const COMEBACK_GAP = 7;
export const PERFECT_WEEK = 7;
export const CLEAN_SWEEP = 30;
export const PHOENIX_FALLS = 3;
// Words of one topic in box 5 for that topic's badge.
export const TOPIC_MASTERY = 20;
const CEFR = ["A1", "A2", "B1", "B2", "C1", "C2"];

export type AchievementInput = {
  days: DayActivity[];
  levels: LevelAccuracy[];
  perBox: Record<number, number>;
  // From the hard-word list: words forgotten twice or more.
  hardWords: { box: number }[];
  longestStreak: number;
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
  // Writing practice. Clean = no mistakes and, when asked, the right tense.
  sentences: number;
  cleanSentences: number;
  // Tenses with a clean sentence, overall and the most on any one word.
  tensesUsed: number;
  wordTenses: number;
  // From my_achievement_extras (learner's own time zone).
  nightReviews: number; // 00:00–04:59
  earlyReviews: number; // 05:00–06:59
  longestCleanRun: number; // most "remembered" answers in a row
  phoenixWords: number; // back to box 1 PHOENIX_FALLS+ times, then mastered
  topicMastered: Partial<Record<Topic, number>>; // words in box 5 per topic
};

// Practised again after at least COMEBACK_GAP days away.
export function hasComeback(days: string[]): boolean {
  const sorted = [...days].sort();
  return sorted.some((day, i) => i > 0 && daysBetween(sorted[i - 1], day) > COMEBACK_GAP);
}

// Practised on a Saturday and the Sunday right after it.
export function hasFullWeekend(days: string[]): boolean {
  const set = new Set(days);
  return days.some((day) => {
    const date = new Date(`${day}T00:00:00Z`);
    if (date.getUTCDay() !== 6) return false;
    date.setUTCDate(date.getUTCDate() + 1);
    return set.has(date.toISOString().slice(0, 10));
  });
}

export function badges(input: AchievementInput): Record<BadgeId, boolean> {
  const reviewDays = input.days.filter((d) => reviewsOf(d) > 0).map((d) => d.day);
  const reviewedLevels = new Set(input.levels.filter((l) => reviewsOf(l) > 0).map((l) => l.level));
  const advancedReviews = input.levels
    .filter((l) => l.level === "C1" || l.level === "C2")
    .reduce((sum, l) => sum + reviewsOf(l), 0);

  return {
    firstStep: input.reviews > 0,
    comeback: hasComeback(reviewDays),
    weekendWarrior: hasFullWeekend(reviewDays),
    sharpshooter: input.reviews >= SHARPSHOOTER.minReviews && (input.accuracy ?? 0) >= SHARPSHOOTER.accuracy,
    allLevels: CEFR.every((level) => reviewedLevels.has(level)),
    advanced: advancedReviews >= ADVANCED_MIN,
    fullHouse: [1, 2, 3, 4, 5].every((box) => (input.perBox[box] ?? 0) > 0),
    perfectWeek:
      (longestStreak(input.days.filter((d) => reviewsOf(d) >= PERFECT_DAY_MIN && d.forgot === 0).map((d) => d.day))
        ?.length ?? 0) >= PERFECT_WEEK,
    tenseMaster: input.wordTenses >= TENSES.length,
    nightOwl: input.nightReviews > 0,
    earlyBird: input.earlyReviews > 0,
    cleanSweep: input.longestCleanRun >= CLEAN_SWEEP,
    phoenix: input.phoenixWords > 0,
  };
}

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

export function achievements(input: AchievementInput) {
  const values = trackValues(input);
  const tracks = TRACK_IDS.map((id) => trackProgress(id, values[id]));
  const earned = badges(input);

  const topics = TOPICS.map((id) => {
    const mastered = input.topicMastered[id] ?? 0;
    return { id, mastered, earned: mastered >= TOPIC_MASTERY };
  });

  const unlocked =
    tracks.reduce((sum, t) => sum + t.tier, 0) +
    BADGE_IDS.filter((id) => earned[id]).length +
    topics.filter((t) => t.earned).length;
  const total = tracks.reduce((sum, t) => sum + t.targets.length, 0) + BADGE_IDS.length + TOPICS.length;

  return { tracks, badges: earned, topics, unlocked, total };
}
