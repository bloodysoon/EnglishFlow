// Duel achievement units from trusted server statistics (my_duel_stats()).
// PROPOSAL ONLY. Used by achievements-sync's `extra` hook (not wired in).
//
// Count thresholds come from the app catalog (src/features/achievements/
// catalog.ts), never restated here. Conditions inside a single duel (round 5
// comeback, the 9-round final blow, 10-point clutch, 100-point dominant,
// 200-point lightning, 10-minute rematch, 6-second speed, 24-hour first duel,
// 10-level upset) are applied in SQL, which returns how many duels met them;
// tests/integration.mjs checks every one at its boundary.

import type { SupabaseClient } from "@supabase/supabase-js";

import { CATALOG, NEW_TRACKS, type BadgeUnit } from "../../src/features/achievements/catalog.ts";

export type DuelStats = {
  version: 1;
  played: number;
  wins: number;
  losses: number;
  draws: number;
  best_win_streak: number;
  distinct_opponents: number;
  wins_beginner: number;
  wins_intermediate: number;
  wins_advanced: number;
  correct_answers: number;
  perfect_duels: number;
  max_score: number;
  comeback_wins: number;
  final_blow_wins: number;
  shutout_wins: number;
  max_vs_one: number;
  max_days_vs_one: number;
  rematches: number;
  revenge_wins: number;
  phoenix_wins: number;
  as_opponent: number;
  as_challenger: number;
  duel_days: number;
  fast_correct: number;
  clutch_wins: number;
  dominant_wins: number;
  upset_wins: number;
  first_day_duels: number;
  max_friends_in_7_days: number;
  finished_total: number;
  excluded_short: number;
  excluded_young_opponent: number;
  excluded_inactive_opponent: number;
  excluded_daily_cap: number;
};
type Stat = Exclude<keyof DuelStats, "version">;

// Track → the statistic its tiers compare against.
const TRACK_STAT: Record<"duelsPlayed" | "duelWins" | "duelWinStreak" | "duelOpponents" | "duelCorrect", Stat> = {
  duelsPlayed: "played",
  duelWins: "wins",
  duelWinStreak: "best_win_streak",
  duelOpponents: "distinct_opponents",
  duelCorrect: "correct_answers",
};

// Badge → statistic, and whether the catalog threshold is the minimum count
// ("count") or a condition already applied per duel in SQL (then ≥ 1).
const BADGE_STAT: Record<string, { stat: Stat; min: "count" | "once" }> = {
  duelWinBeginner: { stat: "wins_beginner", min: "once" },
  duelWinIntermediate: { stat: "wins_intermediate", min: "once" },
  duelWinAdvanced: { stat: "wins_advanced", min: "once" },
  duelPerfect: { stat: "perfect_duels", min: "once" },
  duelLightning: { stat: "max_score", min: "count" }, // max score ≥ 200
  duelComeback: { stat: "comeback_wins", min: "once" },
  duelFinalBlow: { stat: "final_blow_wins", min: "once" },
  duelShutout: { stat: "shutout_wins", min: "once" },
  duelDraw: { stat: "draws", min: "once" },
  duelRivalry: { stat: "max_vs_one", min: "count" },
  duelRematch: { stat: "rematches", min: "once" },
  duelRevenge: { stat: "revenge_wins", min: "once" },
  duelGracious: { stat: "as_opponent", min: "count" },
  duelChallenger: { stat: "as_challenger", min: "count" },
  duelDaily: { stat: "duel_days", min: "count" },
  duelSpeedster: { stat: "fast_correct", min: "once" },
  duelClutch: { stat: "clutch_wins", min: "once" },
  duelDominant: { stat: "dominant_wins", min: "once" },
  friendFirstDuel: { stat: "first_day_duels", min: "once" },
  friendButterfly: { stat: "max_friends_in_7_days", min: "count" },
  friendLoyal: { stat: "max_days_vs_one", min: "count" },
  duelPhoenix: { stat: "phoenix_wins", min: "once" },
  duelUpset: { stat: "upset_wins", min: "once" },
};

// Every unit this module can decide: [catalog id, statistic, minimum].
export const DUEL_RULES: readonly { id: string; stat: Stat; min: number }[] = Object.freeze([
  ...Object.entries(TRACK_STAT).flatMap(([track, stat]) =>
    NEW_TRACKS[track as keyof typeof TRACK_STAT].targets.map((min, i) => ({ id: `track:${track}:${i + 1}`, stat, min })),
  ),
  ...Object.entries(BADGE_STAT).map(([badge, { stat, min }]) => {
    const unit = CATALOG.find((u): u is BadgeUnit => u.kind === "badge" && u.badge === badge);
    if (!unit) throw new Error(`catalog has no badge ${badge}`);
    return { id: unit.id, stat, min: min === "count" ? (unit.threshold ?? 1) : 1 };
  }),
]);

const isStats = (v: unknown): v is DuelStats =>
  !!v && typeof v === "object" && (v as { version?: unknown }).version === 1 && DUEL_RULES.every((r) => Number.isFinite((v as Record<string, unknown>)[r.stat]));

// The units the statistics prove. Anything malformed proves nothing.
export function duelEarnedIds(stats: unknown): string[] {
  if (!isStats(stats)) return [];
  return DUEL_RULES.filter((r) => stats[r.stat] >= r.min).map((r) => r.id).sort();
}

// The achievements-sync `extra` hook: read as the learner. A failed or
// malformed read marks duels "missing" (unavailable), never zero.
export async function duelExtra(user: SupabaseClient): Promise<{ ids: string[]; missing?: "duels" }> {
  try {
    const { data, error } = await user.rpc("my_duel_stats");
    if (error || !isStats(data)) return { ids: [], missing: "duels" };
    return { ids: duelEarnedIds(data) };
  } catch {
    return { ids: [], missing: "duels" };
  }
}
