import type { SupabaseClient } from "@supabase/supabase-js";

import { applyStreakFreezes } from "../learning/streak-freezes.ts";
import {
  achievementInput,
  achievements,
  closestGoals,
  HARD_WORDS_LIMIT,
  monthlyChallenges,
  parseRarity,
  SENTENCE_ROW_CAP,
  type AchievementInput,
  type Achievements,
  type BadgeId,
  type Challenge,
  type TrackId,
  type TrackProgress,
} from "./achievements.ts";
import type { LedgerRow } from "./achievements-v1-view.ts";

// The Achievements screen's data: the web's getMyAchievements and
// getBadgeRarity, read-only. Every call is an existing RPC or table read,
// scoped to the learner by RLS / auth.uid(). Nothing is written here: the
// shared use_streak_freezes call is the only one with a side effect, and it
// is the same call Profile, Stats and Review already share.
//
// Essential: my_statistics and my_learning_summary; without them nothing
// can be shown. Everything else is optional: when it fails, the parts it
// feeds are marked "couldn't check" instead of looking like zero progress.
// A missing input can only lower a count, so anything still earned is real.

export type LoadFailure = "offline" | "failed";
export type Part = "secrets" | "hardWords" | "writing" | "streak" | "rarity";

export type AchievementsData = {
  result: Achievements;
  input: AchievementInput;
  today: string;
  challenge: { current: Challenge; past: Challenge[] };
  goals: TrackProgress[];
  rarity: Record<string, number> | null;
  missing: Part[];
  // The permanent record (achievement_unlocks, own rows only): null = couldn't be read, NEVER "none".
  ledgerRows: LedgerRow[] | null;
  ledgerStale: boolean; // the last good rows of this same account, kept after a failed read
  serverCatalogVersion: number | null; // the database catalog's version, when it could be read
};
export type AchievementsRead = { ok: true; data: AchievementsData } | { ok: false; failure: LoadFailure };

// Untrusted names fall back to UTC, as the web's parseTimeZone does.
export function validTimeZone(value: unknown): string {
  if (typeof value !== "string" || !value || value.length > 64) return "UTC";
  try {
    new Intl.DateTimeFormat("en", { timeZone: value });
    return value;
  } catch {
    return "UTC";
  }
}
export const deviceTimeZone = () => validTimeZone(Intl.DateTimeFormat().resolvedOptions().timeZone);

// What each optional source feeds, so the screen can mark those items.
const FEEDS: Record<Exclude<Part, "rarity">, { badges: BadgeId[]; tracks: TrackId[]; topics: boolean }> = {
  secrets: { badges: ["nightOwl", "earlyBird", "cleanSweep", "phoenix"], tracks: [], topics: true },
  hardWords: { badges: ["leechSlayer"], tracks: [], topics: false },
  writing: { badges: ["firstSentence", "tenseMaster"], tracks: ["sentences", "cleanSentences", "tensesUsed"], topics: false },
  streak: { badges: [], tracks: ["streak"], topics: false },
};
export function unchecked(missing: readonly Part[]) {
  const parts = missing.filter((p): p is Exclude<Part, "rarity"> => p !== "rarity").map((p) => FEEDS[p]);
  return {
    badges: new Set(parts.flatMap((p) => p.badges)),
    tracks: new Set(parts.flatMap((p) => p.tracks)),
    topics: parts.some((p) => p.topics),
  };
}

// The overview's counts. A category is `partial` when an item in it that
// isn't earned couldn't be checked: its count is then a floor, not a total.
export type Count = { value: number; max: number; partial: boolean };
export function overviewCounts(data: Pick<AchievementsData, "result" | "missing">): { badges: Count; milestones: Count; topics: Count; all: Count } {
  const { result } = data;
  const skip = unchecked(data.missing);
  const badges = { value: Object.values(result.badges).filter(Boolean).length, max: Object.keys(result.badges).length, partial: [...skip.badges].some((id) => !result.badges[id]) };
  const milestones = {
    value: result.tracks.reduce((s, t) => s + t.tier, 0),
    max: result.tracks.reduce((s, t) => s + t.targets.length, 0),
    partial: result.tracks.some((t) => skip.tracks.has(t.id) && t.next !== null),
  };
  const topics = { value: result.topics.filter((t) => t.earned).length, max: result.topics.length, partial: skip.topics && result.topics.some((t) => !t.earned) };
  return { badges, milestones, topics, all: { value: result.unlocked, max: result.total, partial: badges.partial || milestones.partial || topics.partial } };
}

// One Supabase answer: data or error (status 0 = never reached the server).
type Res = { data: unknown; error: unknown; status?: number; count?: number | null };
export type Responses = {
  statistics: Res;
  summary: Res;
  frozenDays: string[] | null; // use_streak_freezes, or the row's stored days; null = unknown
  hardWords: Res;
  extras: Res;
  rarity: Res;
  sentences: Res;
  cleanSentences: Res;
  tensed: Res;
  // Optional (older callers and tests leave them out = not read).
  ledger?: Res;
  catalogVersion?: Res;
};

// achievement_unlocks rows → LedgerRow[]; anything unreadable is null (unavailable), never an empty record.
export function parseLedger(res: Res | undefined): LedgerRow[] | null {
  if (!res || res.error || !Array.isArray(res.data)) return null;
  const rows: LedgerRow[] = [];
  for (const r of res.data as { achievement_id?: unknown; unlocked_at?: unknown; catalog_version?: unknown }[]) {
    if (typeof r?.achievement_id !== "string") continue;
    rows.push({ achievement_id: r.achievement_id, unlocked_at: typeof r.unlocked_at === "string" ? r.unlocked_at : "", catalog_version: typeof r.catalog_version === "number" ? r.catalog_version : null });
  }
  return rows;
}
// The catalog's version (one row: the highest), or null when it couldn't be read.
export function parseCatalogVersion(res: Res | undefined): number | null {
  if (!res || res.error || !Array.isArray(res.data)) return null;
  const v = (res.data[0] as { version?: unknown } | undefined)?.version;
  return typeof v === "number" && Number.isInteger(v) ? v : null;
}

// Pure: the answers → what the screen shows.
export function assembleAchievements(r: Responses, fallbackToday: string): AchievementsRead {
  const essential = r.statistics.error ? r.statistics : r.summary.error ? r.summary : null;
  if (essential) return { ok: false, failure: essential.status === 0 ? "offline" : "failed" };

  const writingFailed = !!(r.sentences.error || r.cleanSentences.error || r.tensed.error) || r.sentences.count == null || r.cleanSentences.count == null;
  const missing: Part[] = [];
  if (r.extras.error) missing.push("secrets");
  if (r.hardWords.error) missing.push("hardWords");
  if (writingFailed) missing.push("writing");
  if (r.frozenDays === null) missing.push("streak");
  if (r.rarity.error) missing.push("rarity");

  const { input, today } = achievementInput(
    {
      statistics: r.statistics.data,
      summary: r.summary.data,
      frozenDays: r.frozenDays ?? [],
      hardWords: r.hardWords.error ? [] : r.hardWords.data,
      writing: writingFailed
        ? { sentences: 0, cleanSentences: 0, tensed: [] }
        : { sentences: r.sentences.count ?? 0, cleanSentences: r.cleanSentences.count ?? 0, tensed: r.tensed.data },
      extras: r.extras.error ? null : r.extras.data,
    },
    fallbackToday,
  );
  const result = achievements(input);
  return {
    ok: true,
    data: {
      result,
      input,
      today,
      challenge: monthlyChallenges(input.days, today),
      goals: closestGoals(result.tracks),
      rarity: r.rarity.error ? null : parseRarity(r.rarity.data),
      missing,
      ledgerRows: parseLedger(r.ledger),
      ledgerStale: false,
      serverCatalogVersion: parseCatalogVersion(r.catalogVersion),
    },
  };
}

const isDay = (v: unknown): v is string => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v);

// One parallel round of reads. practice_sentences keeps the web's queries
// (and its 1000-row cap) and adds the learner's own id, which RLS enforces anyway.
export async function loadAchievements(client: SupabaseClient, userId: string, timeZone: string, fallbackToday: string): Promise<AchievementsRead> {
  try {
    const sentences = () => client.from("practice_sentences");
    const [statistics, summary, freezes, hardWords, extras, rarity, all, clean, tensed, ledger, catalogVersion] = await Promise.all([
      client.rpc("my_statistics"),
      client.rpc("my_learning_summary"),
      applyStreakFreezes(client, userId),
      client.rpc("my_hard_words", { p_limit: HARD_WORDS_LIMIT, p_offset: 0 }),
      client.rpc("my_achievement_extras", { p_tz: validTimeZone(timeZone) }),
      client.rpc("badge_rarity"),
      sentences().select("id", { count: "exact", head: true }).eq("user_id", userId),
      sentences().select("id", { count: "exact", head: true }).eq("user_id", userId).eq("issues", "[]").or("tense_ok.is.null,tense_ok.is.true"),
      sentences().select("word_id, tense").eq("user_id", userId).eq("issues", "[]").eq("tense_ok", true).limit(SENTENCE_ROW_CAP),
      // The permanent record: read-only, own rows (RLS "Learners read their unlocks"); nothing here can write it.
      client.from("achievement_unlocks").select("achievement_id, catalog_version, unlocked_at").eq("user_id", userId),
      // One row, not the catalog: is the database on this app's catalog version?
      client.from("achievement_catalog").select("version").order("version", { ascending: false }).limit(1),
    ]);
    // As on Profile: when the shared call can't answer, the row's stored days stand in.
    let frozenDays = freezes;
    if (frozenDays === null) {
      const row = await client.from("profiles").select("frozen_days").eq("id", userId).maybeSingle();
      const stored = row.error ? null : (row.data as { frozen_days?: unknown } | null)?.frozen_days;
      frozenDays = Array.isArray(stored) ? stored.filter(isDay) : null;
    }
    return assembleAchievements({ statistics, summary, frozenDays, hardWords, extras, rarity, sentences: all, cleanSentences: clean, tensed, ledger, catalogVersion }, fallbackToday);
  } catch {
    return { ok: false, failure: "offline" };
  }
}

// ---------------------------------------------------------------------
// Screen state, per account (as Profile's): a read for the signed-in
// account replaces it; a failed one keeps the last data and says so;
// another account never sees the previous one's.
// ---------------------------------------------------------------------

export type AchievementsState = { userId: string | undefined; data: AchievementsData | null; failure: LoadFailure | null };
// `signedIn`: the account now. A read that finishes after a switch is dropped.
export function nextAchievementsState(prev: AchievementsState, userId: string | undefined, read: AchievementsRead, signedIn: string | undefined): AchievementsState {
  if (signedIn !== userId) return prev;
  const data = prev.userId === userId ? prev.data : null;
  if (!read.ok) return { userId, data, failure: read.failure };
  // The record couldn't be read this time: keep this account's last good rows, marked stale (never another account's).
  if (read.data.ledgerRows === null && data?.ledgerRows) {
    return { userId, data: { ...read.data, ledgerRows: data.ledgerRows, ledgerStale: true, serverCatalogVersion: read.data.serverCatalogVersion ?? data.serverCatalogVersion }, failure: null };
  }
  return { userId, data: read.data, failure: null };
}

export type AchievementsView =
  | { kind: "loading" }
  | { kind: "error"; failure: LoadFailure }
  | { kind: "ready"; data: AchievementsData; stale: LoadFailure | null };
export function achievementsView(state: AchievementsState, userId: string | undefined): AchievementsView {
  const mine = state.userId === userId;
  if (mine && state.data) return { kind: "ready", data: state.data, stale: state.failure };
  if (mine && state.failure) return { kind: "error", failure: state.failure };
  return { kind: "loading" };
}
