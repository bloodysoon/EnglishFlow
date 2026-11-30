import type { SupabaseClient } from "@supabase/supabase-js";
import { cookies } from "next/headers";

import type { Topic } from "@/features/dictionary/topics";
import { getHardWords, getLearningOverview, getStatistics } from "@/features/learning/queries";
import { activitySummary, longestStreak, reviewsOf } from "@/features/learning/statistics";
import { getWritingStats } from "@/features/writing/history";
import { logSupabaseError } from "@/lib/supabase/log-error";
import { parseTimeZone, TIME_ZONE_COOKIE } from "@/lib/timezone";
import { achievements } from "./achievements";
import { recordedResult } from "./ledger-overlay";

type Extras = {
  nightReviews: number;
  earlyReviews: number;
  longestCleanRun: number;
  phoenixWords: number;
  topicMastered: Partial<Record<Topic, number>>;
};

const NO_EXTRAS: Extras = { nightReviews: 0, earlyReviews: 0, longestCleanRun: 0, phoenixWords: 0, topicMastered: {} };

// Secret and topic badge data, in the learner's time zone. Missing (no
// migration yet, or an error) means those badges just stay locked.
async function getExtras(supabase: SupabaseClient): Promise<Extras> {
  const timeZone = parseTimeZone((await cookies()).get(TIME_ZONE_COOKIE)?.value);
  const { data, error } = await supabase.rpc("my_achievement_extras", { p_tz: timeZone });
  if (error) {
    logSupabaseError("[Achievements] Extras failed", error);
    return NO_EXTRAS;
  }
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

// Saves what the server can verify: the deployed achievements-sync Edge Function (the same one the mobile app calls),
// with the learner's own session. The server re-reads the learner's data, decides, and records in achievement_unlocks;
// it allows one sync a minute (429 otherwise). Never throws; waits at most SYNC_WAIT_MS.
const SYNC_WAIT_MS = 4_000;
export async function syncAchievements(supabase: SupabaseClient): Promise<void> {
  try {
    await Promise.race([supabase.functions.invoke("achievements-sync", { method: "POST" }), new Promise((r) => setTimeout(r, SYNC_WAIT_MS))]);
  } catch {
    // the record is read as it is
  }
}

// The permanent record: the learner's achievement_unlocks ids (RLS: own rows only), and the ids the server keeps
// behind a trust check (achievement_catalog.trust_source). available = false: the record couldn't be read, so
// nothing may be shown as unlocked (and nothing published from it).
export async function getMyLedger(
  supabase: SupabaseClient,
): Promise<{ available: boolean; recorded: Set<string>; unlockedAt: Map<string, string | null>; gated: Set<string> }> {
  const [rows, gates] = await Promise.all([
    supabase.from("achievement_unlocks").select("achievement_id, unlocked_at, source"),
    supabase.from("achievement_catalog").select("id").not("trust_source", "is", null),
  ]);
  if (gates.error) logSupabaseError("[Achievements] Catalog failed", gates.error);
  const gated = new Set((gates.data ?? []).map((r) => String(r.id)));
  if (rows.error || !Array.isArray(rows.data)) {
    if (rows.error) logSupabaseError("[Achievements] Permanent record failed", rows.error);
    return { available: false, recorded: new Set(), unlockedAt: new Map(), gated };
  }
  // A backfilled row (found on the first sync, earned earlier) is dated when it was recorded, not earned: undated here,
  // so it never reads "New" or "unlocked on <first sync>".
  const unlockedAt = new Map(rows.data.map((r) => [String(r.achievement_id), r.source !== "backfill" && typeof r.unlocked_at === "string" ? r.unlocked_at : null]));
  return { available: true, recorded: new Set(unlockedAt.keys()), unlockedAt, gated };
}

// Everything the achievement rules read, for the signed-in learner. The rules run here for progress only: what is
// unlocked comes from the permanent record (ledger-overlay.ts, shared with the mobile app), after a sync.
export async function getMyAchievements(supabase: SupabaseClient, { sync = true }: { sync?: boolean } = {}) {
  const ledger = (sync ? syncAchievements(supabase) : Promise.resolve()).then(() => getMyLedger(supabase));
  const [stats, overview, hardWords, writing, extras, record] = await Promise.all([
    getStatistics(supabase),
    getLearningOverview(supabase),
    getHardWords(supabase, 50),
    getWritingStats(supabase),
    getExtras(supabase),
    ledger,
  ]);
  const summary = activitySummary(stats.days);

  const local = achievements({
    days: stats.days,
    levels: stats.levels,
    perBox: overview.perBox,
    hardWords,
    // Frozen days keep a streak alive, so they count here too.
    longestStreak: longestStreak([...stats.days.map((d) => d.day), ...overview.frozenDays])?.length ?? 0,
    reviews: summary.reviews,
    accuracy: summary.accuracy,
    mastered: overview.mastered,
    words: overview.total,
    known: overview.known,
    xp: overview.xpTotal,
    level: overview.level.level,
    perfectDays: summary.perfectDays,
    bestDay: summary.bestDay ? reviewsOf(summary.bestDay) : 0,
    activeDays: summary.activeDays,
    ...writing,
    ...extras,
  });

  const result = recordedResult(local, record.recorded, record.gated);
  // `local` (the engine's own evaluation) is progress only; `record` is what is unlocked.
  return { result, local, record, overview, stats, ledgerAvailable: record.available };
}

// Share of learners holding each badge; null until enough learners have a
// snapshot for the numbers to mean something (and stay anonymous).
export const RARITY_MIN_LEARNERS = 20;

export async function getBadgeRarity(supabase: SupabaseClient): Promise<Record<string, number> | null> {
  const { data, error } = await supabase.rpc("badge_rarity");
  if (error) {
    logSupabaseError("[Achievements] Rarity failed", error);
    return null;
  }
  const raw = (data ?? {}) as { total?: unknown; counts?: Record<string, unknown> };
  const total = Number(raw.total ?? 0);
  if (total < RARITY_MIN_LEARNERS) return null;
  return Object.fromEntries(Object.entries(raw.counts ?? {}).map(([id, n]) => [id, Number(n) / total]));
}
