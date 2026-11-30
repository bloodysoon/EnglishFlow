// The achievement catalog, version 1: all 200 units as data (docs/achievements-200.md).
//
// - The original 101 (16 badges, 63 milestone tiers, 22 topics) are listed
//   from the engine's own constants, so their rules and thresholds can't drift
//   from achievements.ts (which matches the web).
// - The 98 new units and The Completionist are data only: no unlock logic
//   here. Until their data exists (later stages) they are "unavailable", never
//   shown as locked or earned.
// - IDs follow the web's notification keys: badge:<id>, track:<id>:<tier>
//   (tier = 1-based position, so a threshold change never renames a unit),
//   topic:<id>.
//
// Pure data, deterministic and JSON-serializable, so Node tests it directly.

import {
  ADVANCED_MIN,
  BADGE_DESCRIPTIONS,
  BADGE_IDS,
  BADGE_NAMES,
  CLEAN_SWEEP,
  COMEBACK_GAP,
  FLAWLESS_MIN,
  PERFECT_WEEK,
  PHOENIX_FALLS,
  SECRET_BADGES,
  SECRET_LABEL,
  SHARPSHOOTER,
  TENSE_COUNT,
  TOPIC_MASTERY,
  TOPIC_NAMES,
  TOPICS,
  TRACK_IDS,
  TRACK_LABELS,
  TRACKS,
  type BadgeId,
  type Topic,
  type TrackId,
} from "./achievements.ts";

export const CATALOG_VERSION = 1;

export type Category = "learning" | "streaks" | "practice" | "topics" | "duels" | "friends" | "special" | "completionist";

// How a unit can be calculated today:
// - engine:   by the existing engine (the original 101)
// - reads:    from data the app already reads; not implemented yet
// - guarded:  data readable, but only abuse-safe with server duel eligibility (none left since v1.1)
// - server:   computed by trusted server statistics and stored by achievement_grant: the 45 duel-stats units
//             (my_duel_stats, since 20261127130100) and the 8 achievement-sources units (my_achievement_sources,
//             since 20261129120300); time_zone-gated ones still wait for their trust gate
// - rpc:      needs a new read-only function
// - backend:  needs schema or the server unlock ledger
export type Readiness = "engine" | "reads" | "guarded" | "server" | "rpc" | "backend";

export type DataSource =
  | "my_statistics"
  | "my_learning_summary"
  | "use_streak_freezes"
  | "my_hard_words"
  | "my_achievement_extras"
  | "practice_sentences"
  | "my_words_by_level"
  | "my_words_by_type"
  | "my_words_by_topic"
  | "my_timeline"
  | "profiles"
  | "xp_events"
  | "duels"
  | "duel_answers"
  | "friendships"
  | "friend_events"
  | "achievement_unlocks";

// What a later backend stage must provide (docs §4, §7).
export type BackendNeed = "duel-stats" | "friend-direction" | "tz-rpc" | "timing-rpc" | "unlock-ledger" | "profiles-hardening";

type Base = {
  id: string;
  name: string;
  description: string;
  category: Category;
  secret: boolean;
  data: DataSource[];
  readiness: Readiness;
  needs: BackendNeed[];
  since: number; // catalog version that introduced it
};
export type BadgeUnit = Base & { kind: "badge"; badge: string; threshold: number | null };
export type TierUnit = Base & { kind: "tier"; track: string; tier: number; tiers: number; threshold: number };
export type TopicUnit = Base & { kind: "topic"; topic: Topic; threshold: number };
export type CatalogUnit = BadgeUnit | TierUnit | TopicUnit;

const n = (v: number) => v.toLocaleString("en");

// ---------------------------------------------------------------------
// The original 101, from the engine.
// ---------------------------------------------------------------------

const ORIGINAL_BADGE_META: Record<BadgeId, { category: Category; data: DataSource[]; threshold: number | null }> = {
  firstStep: { category: "learning", data: ["my_statistics"], threshold: 1 },
  comeback: { category: "streaks", data: ["my_statistics"], threshold: COMEBACK_GAP },
  weekendWarrior: { category: "streaks", data: ["my_statistics"], threshold: null },
  flawless: { category: "practice", data: ["my_statistics"], threshold: FLAWLESS_MIN },
  sharpshooter: { category: "practice", data: ["my_statistics"], threshold: SHARPSHOOTER.minReviews },
  allLevels: { category: "learning", data: ["my_statistics"], threshold: 6 },
  advanced: { category: "learning", data: ["my_statistics"], threshold: ADVANCED_MIN },
  fullHouse: { category: "learning", data: ["my_learning_summary"], threshold: 5 },
  leechSlayer: { category: "practice", data: ["my_hard_words"], threshold: null },
  perfectWeek: { category: "streaks", data: ["my_statistics"], threshold: PERFECT_WEEK },
  firstSentence: { category: "practice", data: ["practice_sentences"], threshold: 1 },
  tenseMaster: { category: "practice", data: ["practice_sentences"], threshold: TENSE_COUNT },
  nightOwl: { category: "special", data: ["my_achievement_extras"], threshold: 1 },
  earlyBird: { category: "special", data: ["my_achievement_extras"], threshold: 1 },
  cleanSweep: { category: "special", data: ["my_achievement_extras"], threshold: CLEAN_SWEEP },
  phoenix: { category: "special", data: ["my_achievement_extras"], threshold: PHOENIX_FALLS },
};

const ORIGINAL_TRACK_META: Record<TrackId, { category: Category; data: DataSource[] }> = {
  streak: { category: "streaks", data: ["my_statistics", "use_streak_freezes"] },
  reviews: { category: "learning", data: ["my_statistics"] },
  mastered: { category: "learning", data: ["my_learning_summary"] },
  words: { category: "learning", data: ["my_learning_summary"] },
  known: { category: "learning", data: ["my_learning_summary"] },
  xp: { category: "learning", data: ["my_learning_summary"] },
  level: { category: "learning", data: ["my_learning_summary"] },
  perfectDays: { category: "streaks", data: ["my_statistics"] },
  bestDay: { category: "practice", data: ["my_statistics"] },
  activeDays: { category: "streaks", data: ["my_statistics"] },
  sentences: { category: "practice", data: ["practice_sentences"] },
  cleanSentences: { category: "practice", data: ["practice_sentences"] },
  tensesUsed: { category: "practice", data: ["practice_sentences"] },
};

const engine = { readiness: "engine" as const, needs: [] as BackendNeed[], since: 0 };

const tiersOf = (track: string, label: { name: string; goal: string }, targets: readonly number[], rest: Omit<Base, "id" | "name" | "description">): TierUnit[] =>
  targets.map((threshold, i) => ({
    kind: "tier",
    id: `track:${track}:${i + 1}`,
    track,
    tier: i + 1,
    tiers: targets.length,
    threshold,
    // As the web's notification title: "Streak · Level 2 of 7".
    name: `${label.name} · Level ${i + 1} of ${targets.length}`,
    description: `${label.goal}: ${n(threshold)}`,
    ...rest,
  }));

const ORIGINAL: CatalogUnit[] = [
  ...BADGE_IDS.map(
    (id): BadgeUnit => ({
      kind: "badge",
      id: `badge:${id}`,
      badge: id,
      name: BADGE_NAMES[id],
      description: BADGE_DESCRIPTIONS[id],
      secret: SECRET_BADGES.has(id),
      ...ORIGINAL_BADGE_META[id],
      ...engine,
    }),
  ),
  ...TRACK_IDS.flatMap((id) => tiersOf(id, TRACK_LABELS[id], TRACKS[id], { secret: false, ...ORIGINAL_TRACK_META[id], ...engine })),
  ...TOPICS.map(
    (topic): TopicUnit => ({
      kind: "topic",
      id: `topic:${topic}`,
      topic,
      threshold: TOPIC_MASTERY,
      name: TOPIC_NAMES[topic],
      description: `Get ${TOPIC_MASTERY} words of this topic into box 5.`,
      category: "topics",
      secret: false,
      data: ["my_achievement_extras"],
      ...engine,
    }),
  ),
];

// ---------------------------------------------------------------------
// Version 1 additions (docs/achievements-200.md §2.2–2.8).
// ---------------------------------------------------------------------

type New = Omit<BadgeUnit, "kind" | "id" | "since" | "secret" | "needs"> & { secret?: boolean; needs?: BackendNeed[] };
const badge = (u: New): BadgeUnit => ({ kind: "badge", id: `badge:${u.badge}`, since: 1, secret: false, needs: [], ...u });
const v1 = { since: 1 };

// Plan limits the new thresholds must respect (web plans.ts / plan_new_words_limit).
export const FREE_PLAN = { newWordsPerDay: 10, ownWordsPerDay: 5 } as const;

const DUEL_SERVER = { readiness: "server" as const, needs: ["duel-stats"] as BackendNeed[] };
const DUEL_DATA: DataSource[] = ["duels"];
const ANSWER_DATA: DataSource[] = ["duels", "duel_answers"];

export const NEW_TRACKS = {
  duelsPlayed: { name: "Duelist", goal: "Duels finished", targets: [1, 10, 25, 50, 100, 250], category: "duels", data: DUEL_DATA, ...DUEL_SERVER },
  duelWins: { name: "Victor", goal: "Duels won", targets: [1, 5, 10, 25, 50, 100, 250], category: "duels", data: DUEL_DATA, ...DUEL_SERVER },
  duelWinStreak: { name: "On a roll", goal: "Duels won in a row", targets: [3, 5, 10], category: "duels", data: DUEL_DATA, ...DUEL_SERVER },
  duelOpponents: { name: "Worthy rivals", goal: "Different friends duelled", targets: [3, 5, 10], category: "duels", data: DUEL_DATA, ...DUEL_SERVER },
  duelCorrect: { name: "Quick study", goal: "Correct duel answers", targets: [50, 250, 1000], category: "duels", data: ANSWER_DATA, ...DUEL_SERVER },
  friends: { name: "Circle", goal: "Friends made", targets: [1, 3, 5, 10, 20], category: "friends", data: ["friend_events"], readiness: "reads", needs: [] },
  ownWords: { name: "Word maker", goal: "Your own words added", targets: [1, 10, 50], category: "learning", data: ["my_learning_summary"], readiness: "reads", needs: [] },
  newWordDays: { name: "Discoverer", goal: `Days with ${FREE_PLAN.newWordsPerDay}+ new words`, targets: [1, 7, 30, 100], category: "learning", data: ["my_learning_summary"], readiness: "reads", needs: [] },
} as const satisfies Record<string, { name: string; goal: string; targets: readonly number[]; category: Category; data: readonly DataSource[]; readiness: Readiness; needs: readonly BackendNeed[] }>;

const NEW_TRACK_UNITS: TierUnit[] = Object.entries(NEW_TRACKS).flatMap(([id, t]) =>
  tiersOf(id, t, t.targets, { category: t.category, secret: false, data: [...t.data], readiness: t.readiness, needs: [...t.needs], ...v1 }),
);

const guardedDuel = (u: Omit<New, "category" | "data" | "readiness" | "needs"> & { data?: DataSource[] }) =>
  badge({ category: "duels", data: DUEL_DATA, ...DUEL_SERVER, ...u });
const answerDuel = (u: Omit<New, "category" | "data" | "readiness" | "needs">) =>
  badge({ category: "duels", data: ANSWER_DATA, ...DUEL_SERVER, ...u });
const reads = (category: Category, data: DataSource[], u: Omit<New, "category" | "data" | "readiness">) => badge({ category, data, readiness: "reads", ...u });

const NEW_BADGES: BadgeUnit[] = [
  // Duels (18 badges; 22 tiers above)
  guardedDuel({ badge: "duelWinBeginner", name: "Beginner champion", description: "Win a Beginner-league duel.", threshold: 1 }),
  guardedDuel({ badge: "duelWinIntermediate", name: "Intermediate champion", description: "Win an Intermediate-league duel.", threshold: 1 }),
  guardedDuel({ badge: "duelWinAdvanced", name: "Advanced champion", description: "Win an Advanced-league duel.", threshold: 1 }),
  answerDuel({ badge: "duelPerfect", name: "Clean sheet", description: "Answer all 10 rounds of a duel correctly.", threshold: 10 }),
  guardedDuel({ badge: "duelLightning", name: "Lightning", description: "Score 200 or more points in one duel.", threshold: 200 }),
  answerDuel({ badge: "duelComeback", name: "Turnaround", description: "Win a duel after trailing at the end of round 5.", threshold: 5 }),
  answerDuel({ badge: "duelFinalBlow", name: "Final blow", description: "Win a duel when behind or tied before the double-points final round.", threshold: 9 }),
  answerDuel({ badge: "duelShutout", name: "Shutout", description: "Win while your opponent answers 5 or more rounds and scores nothing.", threshold: 5 }),
  guardedDuel({ badge: "duelDraw", name: "Dead heat", description: "Finish a duel in a draw.", threshold: 1 }),
  guardedDuel({ badge: "duelRivalry", name: "Rivalry", description: "Finish 10 duels against the same friend.", threshold: 10 }),
  guardedDuel({ badge: "duelRematch", name: "Rematch", description: "Finish a new duel with the same friend started within 10 minutes of the last one.", threshold: 10 }),
  guardedDuel({ badge: "duelRevenge", name: "Revenge", description: "Beat a friend in the duel right after losing to them.", threshold: 1 }),
  guardedDuel({ badge: "duelGracious", name: "Game on", description: "Accept and finish 10 duels you were invited to.", threshold: 10 }),
  guardedDuel({ badge: "duelChallenger", name: "Challenger", description: "Finish 10 duels you started.", threshold: 10 }),
  guardedDuel({ badge: "duelDaily", name: "Regular rival", description: "Finish duels on 7 different days.", threshold: 7 }),
  answerDuel({ badge: "duelSpeedster", name: "Quick draw", description: "Answer a duel round correctly with 6 or more seconds left.", threshold: 6 }),
  guardedDuel({ badge: "duelClutch", name: "Photo finish", description: "Win a duel by 10 points or fewer.", threshold: 10 }),
  guardedDuel({ badge: "duelDominant", name: "Dominant", description: "Win a duel by 100 points or more.", threshold: 100 }),

  // Friends (7 badges; 5 tiers above)
  badge({ badge: "friendInviter", name: "Inviter", description: "Have a friend request you sent accepted.", threshold: 1, category: "friends", data: ["friend_events"], readiness: "server", needs: ["friend-direction"] }),
  badge({ badge: "friendWelcome", name: "Open door", description: "Accept a friend request.", threshold: 1, category: "friends", data: ["friend_events"], readiness: "server", needs: ["friend-direction"] }),
  reads("friends", ["friendships"], { badge: "friendMonth", name: "Good company", description: "Stay friends with someone for 30 days.", threshold: 30 }),
  reads("friends", ["friendships"], { badge: "friendYear", name: "Old friends", description: "Stay friends with someone for 365 days.", threshold: 365 }),
  badge({ badge: "friendFirstDuel", name: "Ice breaker", description: "Finish a duel with a friend within 24 hours of becoming friends.", threshold: 24, category: "friends", data: ["friend_events", "duels"], ...DUEL_SERVER }),
  badge({ badge: "friendButterfly", name: "Social butterfly", description: "Finish duels with 5 different friends within 7 days.", threshold: 5, category: "friends", data: DUEL_DATA, ...DUEL_SERVER }),
  badge({ badge: "friendLoyal", name: "Loyal rival", description: "Finish duels with the same friend on 7 different days.", threshold: 7, category: "friends", data: DUEL_DATA, ...DUEL_SERVER }),

  // Learning (13 badges; 7 tiers above)
  reads("learning", ["my_learning_summary"], { badge: "level75", name: "Mythic", description: "Reach learner level 75.", threshold: 75 }),
  reads("learning", ["my_learning_summary"], { badge: "level100", name: "Legend", description: "Reach learner level 100.", threshold: 100 }),
  ...(["A1", "A2", "B1", "B2", "C1", "C2"] as const).map((level) =>
    reads("learning", ["my_words_by_level"], { badge: `master${level}`, name: `${level} master`, description: `Get 25 ${level} words into box 5.`, threshold: 25 }),
  ),
  reads("learning", ["my_words_by_type"], { badge: "allRounder", name: "All-rounder", description: "Master 10 nouns, 10 verbs, 10 adjectives and 10 adverbs.", threshold: 10 }),
  reads("learning", ["my_words_by_topic"], { badge: "topicExplorer", name: "Explorer of topics", description: "Learn words from 10 different topics.", threshold: 10 }),
  reads("learning", ["my_words_by_topic"], { badge: "topicAll", name: "Well-rounded", description: `Master at least one word in each of the ${TOPICS.length} topics.`, threshold: TOPICS.length }),
  reads("learning", ["my_achievement_extras"], { badge: "topicBadges5", name: "Specialist", description: "Earn 5 topic badges.", threshold: 5 }),
  reads("learning", ["my_achievement_extras"], { badge: "topicBadges11", name: "Expert", description: "Earn 11 topic badges.", threshold: 11 }),

  // Streaks & activity (10)
  badge({ badge: "streak500", name: "Unstoppable", description: "Keep a 500-day streak.", threshold: 500, category: "streaks", data: ["my_statistics", "use_streak_freezes"], readiness: "reads", needs: ["profiles-hardening"] }),
  badge({ badge: "streak730", name: "Two-year flame", description: "Keep a 730-day streak.", threshold: 730, category: "streaks", data: ["my_statistics", "use_streak_freezes"], readiness: "reads", needs: ["profiles-hardening"] }),
  reads("streaks", ["my_statistics"], { badge: "activeDays500", name: "Devoted", description: "Practise on 500 days.", threshold: 500 }),
  reads("streaks", ["my_statistics"], { badge: "activeDays1000", name: "Thousand days", description: "Practise on 1,000 days.", threshold: 1000 }),
  badge({ badge: "freezeSaved", name: "Safety net", description: "Have a streak freeze fill a missed day.", threshold: 1, category: "streaks", data: ["use_streak_freezes"], readiness: "reads", needs: ["profiles-hardening"] }),
  reads("streaks", ["my_statistics"], { badge: "freezeless30", name: "Iron will", description: "Keep a 30-day streak without a single frozen day.", threshold: 30 }),
  reads("streaks", ["my_statistics"], { badge: "fullMonth", name: "Full month", description: "Practise on every day of a calendar month (UTC).", threshold: null }),
  reads("streaks", ["my_statistics"], { badge: "steadyYear", name: "Steady year", description: "Practise on 200 days within one calendar year (UTC).", threshold: 200 }),
  reads("streaks", ["my_statistics"], { badge: "comebackStrong", name: "Back for good", description: "Return after 30 or more days away, then build a 7-day streak.", threshold: 30 }),
  reads("streaks", ["my_statistics"], { badge: "marathonWeek", name: "Marathon week", description: "Do 500 reviews within 7 days in a row.", threshold: 500 }),

  // Practice & mastery (10)
  reads("practice", ["practice_sentences"], { badge: "sentenceRun", name: "Clean streak", description: "Write 10 clean sentences in a row.", threshold: 10 }),
  reads("practice", ["practice_sentences"], { badge: "wordSentences", name: "Wide writer", description: "Write sentences for 50 different words.", threshold: 50 }),
  badge({ badge: "masteryOnSchedule", name: "On schedule", description: "Master a word within 30 days of starting it.", threshold: 30, category: "practice", data: ["xp_events", "my_learning_summary"], readiness: "server", needs: ["timing-rpc"] }),
  badge({ badge: "masteryNoForget", name: "Never forgotten", description: "Master a word without ever forgetting it.", threshold: 1, category: "practice", data: ["xp_events"], readiness: "server", needs: ["timing-rpc"] }),
  reads("practice", ["my_statistics"], { badge: "masteryPace", name: "Steady pace", description: "Average 40 days or less to mastery over 20 or more words.", threshold: 40 }),
  reads("practice", ["my_statistics"], { badge: "accuracy95", name: "Marksman", description: "Keep 95% accuracy over at least 1,000 reviews.", threshold: 1000 }),
  reads("practice", ["my_achievement_extras"], { badge: "unbroken100", name: "Unbroken", description: "Remember 100 words in a row without forgetting one.", threshold: 100 }),
  reads("practice", ["my_statistics"], { badge: "perfectDay50", name: "Perfect fifty", description: "Remember 50 or more words in one day without forgetting any.", threshold: 50 }),
  reads("practice", ["my_timeline"], { badge: "boxClimber", name: "Box climber", description: "Move 50 words up a box in one day.", threshold: 50 }),
  reads("practice", ["my_hard_words"], { badge: "hardWordsTamed", name: "Tamer", description: "Get 10 of your 50 hardest words into box 5.", threshold: 10 }),

  // Special / secret (6)
  badge({ badge: "newYear", name: "First light", description: "Review a word on January 1.", threshold: 1, category: "special", secret: true, data: ["xp_events", "profiles"], readiness: "server", needs: ["tz-rpc"] }),
  badge({ badge: "anniversary", name: "One year in", description: "Review a word on your account's first anniversary.", threshold: 365, category: "special", secret: true, data: ["xp_events", "profiles"], readiness: "server", needs: ["tz-rpc"] }),
  badge({ badge: "whirlwind", name: "Whirlwind", description: "Do 50 reviews within 10 minutes.", threshold: 50, category: "special", secret: true, data: ["xp_events"], readiness: "server", needs: ["timing-rpc"] }),
  badge({ badge: "aroundTheClock", name: "Around the clock", description: "Review words in all 24 hours of the day.", threshold: 24, category: "special", secret: true, data: ["xp_events", "profiles"], readiness: "server", needs: ["tz-rpc"] }),
  badge({ badge: "duelPhoenix", name: "Rising again", description: "Win a duel right after losing 3 in a row.", threshold: 3, category: "special", secret: true, data: DUEL_DATA, ...DUEL_SERVER }),
  badge({ badge: "duelUpset", name: "Giant slayer", description: "Beat a friend 10 or more levels above you.", threshold: 10, category: "special", secret: true, data: ["duels", "xp_events"], ...DUEL_SERVER }),
];

export const COMPLETIONIST_ID = "badge:completionist";

const COMPLETIONIST: BadgeUnit = badge({
  badge: "completionist",
  name: "The Completionist",
  description: "Earn every other achievement.",
  threshold: 199,
  category: "completionist",
  secret: true,
  data: ["achievement_unlocks"],
  // Server-authoritative: the app never awards it.
  readiness: "backend",
  needs: ["unlock-ledger"],
});

// The order is the catalog's display order; it never depends on runtime state.
export const CATALOG: readonly CatalogUnit[] = Object.freeze([...ORIGINAL, ...NEW_TRACK_UNITS, ...NEW_BADGES, COMPLETIONIST]);

// ---------------------------------------------------------------------
// The Completionist's prerequisites, version 1: written out, never derived,
// so adding units later can't change what earning it meant. A future version
// adds its own list (e.g. COMPLETIONIST_V2); this one stays frozen.
// ---------------------------------------------------------------------

export const COMPLETIONIST_V1: readonly string[] = Object.freeze([
  // 16 badges
  "badge:firstStep", "badge:comeback", "badge:weekendWarrior", "badge:flawless", "badge:sharpshooter", "badge:allLevels",
  "badge:advanced", "badge:fullHouse", "badge:leechSlayer", "badge:perfectWeek", "badge:firstSentence", "badge:tenseMaster",
  "badge:nightOwl", "badge:earlyBird", "badge:cleanSweep", "badge:phoenix",
  // 63 milestone tiers
  "track:streak:1", "track:streak:2", "track:streak:3", "track:streak:4", "track:streak:5", "track:streak:6", "track:streak:7",
  "track:reviews:1", "track:reviews:2", "track:reviews:3", "track:reviews:4", "track:reviews:5", "track:reviews:6",
  "track:mastered:1", "track:mastered:2", "track:mastered:3", "track:mastered:4", "track:mastered:5", "track:mastered:6",
  "track:words:1", "track:words:2", "track:words:3", "track:words:4", "track:words:5",
  "track:known:1", "track:known:2", "track:known:3", "track:known:4",
  "track:xp:1", "track:xp:2", "track:xp:3", "track:xp:4", "track:xp:5",
  "track:level:1", "track:level:2", "track:level:3", "track:level:4",
  "track:perfectDays:1", "track:perfectDays:2", "track:perfectDays:3", "track:perfectDays:4", "track:perfectDays:5",
  "track:bestDay:1", "track:bestDay:2", "track:bestDay:3", "track:bestDay:4",
  "track:activeDays:1", "track:activeDays:2", "track:activeDays:3", "track:activeDays:4",
  "track:sentences:1", "track:sentences:2", "track:sentences:3", "track:sentences:4", "track:sentences:5",
  "track:cleanSentences:1", "track:cleanSentences:2", "track:cleanSentences:3", "track:cleanSentences:4",
  "track:tensesUsed:1", "track:tensesUsed:2", "track:tensesUsed:3", "track:tensesUsed:4",
  // 22 topics
  "topic:sport", "topic:travel", "topic:food", "topic:work", "topic:education", "topic:health", "topic:body", "topic:home",
  "topic:family", "topic:clothes", "topic:nature", "topic:animals", "topic:city", "topic:shopping", "topic:money",
  "topic:technology", "topic:media", "topic:arts", "topic:science", "topic:business", "topic:feelings", "topic:time",
  // 34 new milestone tiers
  "track:duelsPlayed:1", "track:duelsPlayed:2", "track:duelsPlayed:3", "track:duelsPlayed:4", "track:duelsPlayed:5", "track:duelsPlayed:6",
  "track:duelWins:1", "track:duelWins:2", "track:duelWins:3", "track:duelWins:4", "track:duelWins:5", "track:duelWins:6", "track:duelWins:7",
  "track:duelWinStreak:1", "track:duelWinStreak:2", "track:duelWinStreak:3",
  "track:duelOpponents:1", "track:duelOpponents:2", "track:duelOpponents:3",
  "track:duelCorrect:1", "track:duelCorrect:2", "track:duelCorrect:3",
  "track:friends:1", "track:friends:2", "track:friends:3", "track:friends:4", "track:friends:5",
  "track:ownWords:1", "track:ownWords:2", "track:ownWords:3",
  "track:newWordDays:1", "track:newWordDays:2", "track:newWordDays:3", "track:newWordDays:4",
  // 64 new badges
  "badge:duelWinBeginner", "badge:duelWinIntermediate", "badge:duelWinAdvanced", "badge:duelPerfect", "badge:duelLightning",
  "badge:duelComeback", "badge:duelFinalBlow", "badge:duelShutout", "badge:duelDraw", "badge:duelRivalry", "badge:duelRematch",
  "badge:duelRevenge", "badge:duelGracious", "badge:duelChallenger", "badge:duelDaily", "badge:duelSpeedster", "badge:duelClutch",
  "badge:duelDominant",
  "badge:friendInviter", "badge:friendWelcome", "badge:friendMonth", "badge:friendYear", "badge:friendFirstDuel",
  "badge:friendButterfly", "badge:friendLoyal",
  "badge:level75", "badge:level100", "badge:masterA1", "badge:masterA2", "badge:masterB1", "badge:masterB2", "badge:masterC1",
  "badge:masterC2", "badge:allRounder", "badge:topicExplorer", "badge:topicAll", "badge:topicBadges5", "badge:topicBadges11",
  "badge:streak500", "badge:streak730", "badge:activeDays500", "badge:activeDays1000", "badge:freezeSaved", "badge:freezeless30",
  "badge:fullMonth", "badge:steadyYear", "badge:comebackStrong", "badge:marathonWeek",
  "badge:sentenceRun", "badge:wordSentences", "badge:masteryOnSchedule", "badge:masteryNoForget", "badge:masteryPace",
  "badge:accuracy95", "badge:unbroken100", "badge:perfectDay50", "badge:boxClimber", "badge:hardWordsTamed",
  "badge:newYear", "badge:anniversary", "badge:whirlwind", "badge:aroundTheClock", "badge:duelPhoenix", "badge:duelUpset",
]);

// ---------------------------------------------------------------------
// Reading the catalog (no unlock logic: the engine and, later, the server decide).
// ---------------------------------------------------------------------

// Only the original units can be calculated today; everything else is
// "unavailable", never shown as locked or earned.
export const calculable = (unit: CatalogUnit) => unit.readiness === "engine";

// What may be shown about a unit. An unearned secret keeps its name, rule,
// threshold and data sources to itself, and reads as "special" (so the
// category can't give away which secret, or that it is the Completionist).
export function visibleUnit(unit: CatalogUnit, earned: boolean) {
  if (!unit.secret || earned) return { id: unit.id, hidden: false, name: unit.name, description: unit.description, category: unit.category };
  return { id: unit.id, hidden: true, name: SECRET_LABEL.name, description: SECRET_LABEL.description, category: "special" as Category };
}
