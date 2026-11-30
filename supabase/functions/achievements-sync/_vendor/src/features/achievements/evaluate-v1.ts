// Evaluation of catalog v1's 99 new units (docs/achievements-200.md).
// NOT used by any screen or sync yet: the app still shows the original 101.
//
// - Units whose data the app can read are evaluated here, with the catalog's
//   thresholds and the engine's helpers (nothing restated).
// - Units that need the server (duel statistics, new RPCs, schema, the
//   permanent unlock record) are "unavailable" with a reason; the client never
//   evaluates them, duel units included (backend-proposals/duel-achievements).
// - Unknown is never zero. With a source missing, a value is only a lower
//   bound: it can prove an unlock, never rule one out, so short of the target
//   the unit is "unavailable", not "locked".
// - Calculated "earned" is provisional; once the permanent record exists, its
//   rows win (withLedger).
//
// Pure and deterministic, so Node tests it directly.

import type { Part } from "./achievements-api.ts";
import { type AchievementInput, type Achievements, TOPICS } from "./achievements.ts";
import { CATALOG, NEW_TRACKS, visibleUnit, type BadgeUnit, type CatalogUnit } from "./catalog.ts";
import { daysBetween, longestStreak, reviewsOf, type WordGroup } from "../statistics/statistics.ts";

// ---------------------------------------------------------------------
// Coverage: where each of the 200 units gets its answer.
// ---------------------------------------------------------------------

export type Source = "engine" | "client-reads" | "duel-stats" | "rpc" | "schema" | "ledger";
// Inputs a learner can still write or choose (the permanent record gates these).
export type Hardening = "frozen_days" | "practice_sentences" | "time_zone" | null;

// Counted in the learner's local time (trusted once the time zone is stored server-side).
const TIME_ZONE_UNITS = new Set(["badge:nightOwl", "badge:earlyBird", "badge:newYear", "badge:anniversary", "badge:aroundTheClock"]);
const RPC_UNITS = new Set(["badge:masteryOnSchedule", "badge:masteryNoForget", "badge:newYear", "badge:anniversary", "badge:whirlwind", "badge:aroundTheClock"]);
const SCHEMA_UNITS = new Set(["badge:friendInviter", "badge:friendWelcome"]);

export function coverage(unit: CatalogUnit): { source: Source; hardening: Hardening } {
  const hardening: Hardening = unit.data.includes("use_streak_freezes")
    ? "frozen_days"
    : unit.data.includes("practice_sentences")
      ? "practice_sentences"
      : TIME_ZONE_UNITS.has(unit.id)
        ? "time_zone"
        : null;
  if (unit.readiness === "engine") return { source: "engine", hardening };
  if (unit.data.includes("achievement_unlocks")) return { source: "ledger", hardening };
  if (unit.needs.includes("duel-stats")) return { source: "duel-stats", hardening };
  if (RPC_UNITS.has(unit.id)) return { source: "rpc", hardening };
  if (SCHEMA_UNITS.has(unit.id)) return { source: "schema", hardening };
  return { source: "client-reads", hardening };
}

// ---------------------------------------------------------------------
// Inputs beyond the engine's, as parsed from existing reads. null = not read
// or failed (never treated as zero).
// ---------------------------------------------------------------------

export type ExtraInputs = {
  wordsByLevel: WordGroup[] | null; // my_words_by_level
  wordsByType: WordGroup[] | null; // my_words_by_type
  wordsByTopic: WordGroup[] | null; // my_words_by_topic
  ownWords: number | null; // count of words with owner_id = me (RLS: own custom words)
  introducedPerDay: Record<string, number> | null; // parseIntroducedPerDay(my_learning_summary)
  friendsEver: number | null; // parseFriendsEver(friend_events)
  friendDays: number[] | null; // parseFriendDays(friends_list, today)
  sentences: { rows: { wordId: string; clean: boolean }[]; complete: boolean } | null; // oldest first
  promotions: { sure: number; possible: number }[] | null; // parsePromotions(my_timeline)
  mastery: { count: number; avgDays: number | null } | null; // my_statistics.mastery
  frozenDays: readonly string[] | null; // stored frozen days
};

// my_learning_summary rows → new words introduced per day (known words excluded).
export function parseIntroducedPerDay(summary: unknown): Record<string, number> | null {
  const words = (summary as { words?: unknown } | null)?.words;
  if (!Array.isArray(words)) return null;
  const out: Record<string, number> = {};
  for (const r of words as { introduced_on?: unknown; known?: unknown; count?: unknown }[]) {
    if (r.known || typeof r.introduced_on !== "string") continue;
    out[r.introduced_on] = (out[r.introduced_on] ?? 0) + (Number(r.count) || 1);
  }
  return out;
}

// friend_events rows → different friends ever (a deleted account counts by its username snapshot).
export function parseFriendsEver(rows: unknown): number | null {
  if (!Array.isArray(rows)) return null;
  return new Set(rows.map((r: { friend_id?: unknown; friend_username?: unknown }) => (r.friend_id ? `id:${r.friend_id}` : `name:${r.friend_username}`))).size;
}

// friends_list rows → whole days each current friendship has lasted.
export function parseFriendDays(rows: unknown, today: string): number[] | null {
  if (!Array.isArray(rows)) return null;
  return rows
    .filter((r: { kind?: unknown; since?: unknown }) => r.kind === "friend" && typeof r.since === "string")
    .map((r: { since: string }) => daysBetween(r.since.slice(0, 10), today));
}

// my_timeline days → promotions per day. Arrivals in boxes 2–4 are certain
// promotions; box 5 counts both 4→5 moves and reviews already in box 5.
export function parsePromotions(timeline: unknown): { sure: number; possible: number }[] | null {
  const days = (timeline as { days?: unknown } | null)?.days ?? timeline;
  if (!Array.isArray(days)) return null;
  return days.map((d: { boxes?: Record<string, { count?: unknown }> }) => {
    const n = (b: number) => Number(d.boxes?.[b]?.count ?? 0);
    const sure = n(2) + n(3) + n(4);
    return { sure, possible: sure + n(5) };
  });
}

// ---------------------------------------------------------------------
// Evaluation
// ---------------------------------------------------------------------

export type UnitResult =
  | { id: string; status: "earned" | "locked"; progress: { value: number; target: number } | null; hardening: Hardening }
  | { id: string; status: "unavailable"; reason: string };

const threshold = (badge: string) => (CATALOG.find((u): u is BadgeUnit => u.kind === "badge" && u.badge === badge)!.threshold ?? 1);

// value ≥ target → earned. Short of it: locked if the value is complete,
// unavailable if it's only a lower bound (a source missing).
type Measure = { value: number; target: number; complete: boolean } | { unavailable: string };
const measure = (value: number, target: number, complete = true): Measure => ({ value, target, complete });
const missing = (source: string): Measure => ({ unavailable: `missing:${source}` });

function decide(id: string, m: Measure, hardening: Hardening): UnitResult {
  if ("unavailable" in m) return { id, status: "unavailable", reason: m.unavailable };
  if (m.value >= m.target) return { id, status: "earned", progress: null, hardening };
  if (!m.complete) return { id, status: "unavailable", reason: "partial" };
  return { id, status: "locked", progress: { value: m.value, target: m.target }, hardening };
}

const days = (input: AchievementInput) => input.days.map((d) => d.day);

// Calendar helpers on UTC "YYYY-MM-DD" days.
const monthLength = (ym: string) => new Date(Date.UTC(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)), 0)).getUTCDate();
function bestMonthCoverage(list: string[]): { value: number; target: number } {
  const per = new Map<string, Set<string>>();
  for (const d of list) per.set(d.slice(0, 7), (per.get(d.slice(0, 7)) ?? new Set()).add(d));
  let best = { value: 0, target: 31 };
  for (const [ym, set] of per) if (set.size / monthLength(ym) > best.value / best.target) best = { value: set.size, target: monthLength(ym) };
  return best;
}
function maxSumInWindow(points: { day: string; n: number }[], windowDays: number): number {
  const sorted = [...points].sort((a, b) => (a.day < b.day ? -1 : 1));
  let best = 0;
  let sum = 0;
  let start = 0;
  for (let i = 0; i < sorted.length; i++) {
    sum += sorted[i].n;
    while (daysBetween(sorted[start].day, sorted[i].day) >= windowDays) sum -= sorted[start++].n;
    best = Math.max(best, sum);
  }
  return best;
}
// Back after ≥ `gap` days between practice days, then `run` days in a row from the return.
function comebackRun(list: string[], gap: number, run: number): boolean {
  const sorted = [...new Set(list)].sort();
  for (let i = 1; i < sorted.length; i++) {
    if (daysBetween(sorted[i - 1], sorted[i]) < gap) continue;
    let len = 1;
    while (i + len < sorted.length && daysBetween(sorted[i + len - 1], sorted[i + len]) === 1) len++;
    if (len >= run) return true;
  }
  return false;
}
const longestRun = <T>(rows: T[], ok: (r: T) => boolean) => rows.reduce((acc, r) => (ok(r) ? { cur: acc.cur + 1, best: Math.max(acc.best, acc.cur + 1) } : { cur: 0, best: acc.best }), { cur: 0, best: 0 }).best;

// The client-reads units: id → how to measure it.
function rules(input: AchievementInput, result: Achievements, gaps: ReadonlySet<Part>, x: ExtraInputs): Record<string, Measure> {
  const group = (list: WordGroup[] | null, key: string) => list?.find((g) => g.key === key);
  const out: Record<string, Measure> = {};

  // Learning
  out["badge:level75"] = measure(input.level, threshold("level75"));
  out["badge:level100"] = measure(input.level, threshold("level100"));
  for (const lv of ["A1", "A2", "B1", "B2", "C1", "C2"])
    out[`badge:master${lv}`] = x.wordsByLevel ? measure(group(x.wordsByLevel, lv)?.mastered ?? 0, threshold(`master${lv}`)) : missing("my_words_by_level");
  NEW_TRACKS.ownWords.targets.forEach((t, i) => (out[`track:ownWords:${i + 1}`] = x.ownWords === null ? missing("own_words") : measure(x.ownWords, t)));
  out["badge:allRounder"] = x.wordsByType
    ? measure(Math.min(...["noun", "verb", "adj", "adv"].map((k) => group(x.wordsByType, k)?.mastered ?? 0)), threshold("allRounder"))
    : missing("my_words_by_type");
  out["badge:topicExplorer"] = x.wordsByTopic
    ? measure(x.wordsByTopic.filter((g) => g.learning + g.mastered > 0 && (TOPICS as readonly string[]).includes(g.key)).length, threshold("topicExplorer"))
    : missing("my_words_by_topic");
  out["badge:topicAll"] = x.wordsByTopic
    ? measure(TOPICS.filter((t) => (group(x.wordsByTopic, t)?.mastered ?? 0) > 0).length, threshold("topicAll"))
    : missing("my_words_by_topic");
  const topicsEarned = result.topics.filter((t) => t.earned).length;
  out["badge:topicBadges5"] = measure(topicsEarned, threshold("topicBadges5"), !gaps.has("secrets"));
  out["badge:topicBadges11"] = measure(topicsEarned, threshold("topicBadges11"), !gaps.has("secrets"));
  const goalDays = x.introducedPerDay ? Object.values(x.introducedPerDay).filter((n) => n >= 10).length : null;
  NEW_TRACKS.newWordDays.targets.forEach((t, i) => (out[`track:newWordDays:${i + 1}`] = goalDays === null ? missing("my_learning_summary") : measure(goalDays, t)));

  // Streaks & activity
  out["badge:streak500"] = measure(input.longestStreak, threshold("streak500"), !gaps.has("streak"));
  out["badge:streak730"] = measure(input.longestStreak, threshold("streak730"), !gaps.has("streak"));
  out["badge:activeDays500"] = measure(input.activeDays, threshold("activeDays500"));
  out["badge:activeDays1000"] = measure(input.activeDays, threshold("activeDays1000"));
  out["badge:freezeSaved"] = x.frozenDays === null ? missing("frozen_days") : measure(x.frozenDays.length, threshold("freezeSaved"));
  out["badge:freezeless30"] = measure(longestStreak(days(input))?.length ?? 0, threshold("freezeless30"));
  const month = bestMonthCoverage(days(input));
  out["badge:fullMonth"] = measure(month.value, month.target);
  const perYear = new Map<string, number>();
  for (const d of days(input)) perYear.set(d.slice(0, 4), (perYear.get(d.slice(0, 4)) ?? 0) + 1);
  out["badge:steadyYear"] = measure(Math.max(0, ...perYear.values()), threshold("steadyYear"));
  out["badge:comebackStrong"] = measure(comebackRun(days(input), threshold("comebackStrong"), 7) ? 1 : 0, 1);
  out["badge:marathonWeek"] = measure(maxSumInWindow(input.days.map((d) => ({ day: d.day, n: reviewsOf(d) })), 7), threshold("marathonWeek"));

  // Practice & mastery
  if (!x.sentences) out["badge:sentenceRun"] = out["badge:wordSentences"] = missing("practice_sentences");
  else {
    out["badge:sentenceRun"] = measure(longestRun(x.sentences.rows, (r) => r.clean), threshold("sentenceRun"), x.sentences.complete);
    out["badge:wordSentences"] = measure(new Set(x.sentences.rows.map((r) => r.wordId)).size, threshold("wordSentences"), x.sentences.complete);
  }
  const pace = threshold("masteryPace");
  out["badge:masteryPace"] = !x.mastery
    ? missing("my_statistics.mastery")
    : x.mastery.count < 20
      ? measure(x.mastery.count, 20)
      : measure(x.mastery.avgDays !== null && x.mastery.avgDays <= pace ? 1 : 0, 1);
  out["badge:accuracy95"] = measure(input.reviews >= threshold("accuracy95") && (input.accuracy ?? 0) >= 0.95 ? 1 : 0, 1);
  out["badge:unbroken100"] = measure(input.longestCleanRun, threshold("unbroken100"), !gaps.has("secrets"));
  out["badge:perfectDay50"] = measure(Math.max(0, ...input.days.filter((d) => d.forgot === 0).map((d) => d.remembered)), threshold("perfectDay50"));
  if (!x.promotions) out["badge:boxClimber"] = missing("my_timeline");
  else {
    const target = threshold("boxClimber");
    const sure = Math.max(0, ...x.promotions.map((p) => p.sure));
    const possible = Math.max(0, ...x.promotions.map((p) => p.possible));
    // Certain promotions prove it; if even the upper bound falls short it's locked; in between, unknown.
    out["badge:boxClimber"] = sure >= target ? measure(sure, target) : possible < target ? measure(sure, target) : { unavailable: "ambiguous:box-5" };
  }
  out["badge:hardWordsTamed"] = measure(input.hardWords.filter((w) => w.box === 5).length, threshold("hardWordsTamed"), !gaps.has("hardWords"));

  // Friends
  NEW_TRACKS.friends.targets.forEach((t, i) => (out[`track:friends:${i + 1}`] = x.friendsEver === null ? missing("friend_events") : measure(x.friendsEver, t)));
  out["badge:friendMonth"] = x.friendDays === null ? missing("friends_list") : measure(Math.max(0, ...x.friendDays), threshold("friendMonth"));
  out["badge:friendYear"] = x.friendDays === null ? missing("friends_list") : measure(Math.max(0, ...x.friendDays), threshold("friendYear"));
  return out;
}

const REASON: Record<Exclude<Source, "engine" | "client-reads">, string> = {
  "duel-stats": "server:duel-stats",
  rpc: "server:rpc",
  schema: "server:schema",
  ledger: "server:ledger",
};

// Every catalog-v1 unit added after the original 101, in catalog order.
export function evaluateNew(input: AchievementInput, result: Achievements, gaps: readonly Part[], extra: ExtraInputs): UnitResult[] {
  const measures = rules(input, result, new Set(gaps), extra);
  return CATALOG.filter((u) => u.since === 1).map((u) => {
    const { source, hardening } = coverage(u);
    if (source !== "client-reads") return { id: u.id, status: "unavailable", reason: REASON[source as keyof typeof REASON] };
    return decide(u.id, measures[u.id], hardening);
  });
}

// Once the permanent record exists, its rows win: a recorded unit is earned
// whatever today's calculation says. null = the record wasn't readable.
export function withLedger(results: UnitResult[], ledger: ReadonlySet<string> | null): (UnitResult & { recorded: boolean })[] {
  return results.map((r) =>
    ledger?.has(r.id)
      ? { id: r.id, status: "earned", progress: null, hardening: "hardening" in r ? r.hardening : null, recorded: true }
      : { ...r, recorded: false },
  );
}

// What a screen may show: an unearned secret gives away nothing (no name,
// rule, threshold, progress, reason or category beyond "special").
export function publicView(r: UnitResult) {
  const unit = CATALOG.find((u) => u.id === r.id)!;
  const earned = r.status === "earned";
  const v = visibleUnit(unit, earned);
  if (v.hidden) return { ...v, status: r.status === "unavailable" ? "unavailable" : "locked", progress: null, reason: null };
  return { ...v, status: r.status, progress: r.status === "locked" ? r.progress : null, reason: r.status === "unavailable" ? r.reason : null };
}
