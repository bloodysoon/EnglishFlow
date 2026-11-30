// The last eight catalog units (plus nightOwl / earlyBird from zone history)
// from my_achievement_sources(). PROPOSAL ONLY: no screen or deployed sync
// uses it. Thresholds come from the app catalog, never restated.

import type { SupabaseClient } from "@supabase/supabase-js";

import { CATALOG, type BadgeUnit } from "../../src/features/achievements/catalog.ts";

export type SourceFacts = {
  version: 1;
  mastered_words: number;
  mastered_unlinked: number; // mastery events whose word was deleted
  mastered_without_start: number; // mastered words with no user_words start day any more
  on_schedule_best_days: number | null;
  no_forget_words: number;
  whirlwind_best: number;
  zone_registered: boolean;
  unzoned_reviews: number; // reviews before the first stored zone: no local time known
  night_reviews: number;
  early_reviews: number;
  new_year_reviews: number;
  local_hours: number;
  anniversary_reviews: number;
  anniversary_due: boolean;
  anniversary_zone_known: boolean;
  invited_friends: number;
  accepted_friends: number;
  unknown_direction_friends: number;
};

export type SourceState =
  | { status: "earned" }
  | { status: "locked"; progress: { value: number; target: number } | null }
  | { status: "missing-history"; detail: string } // evidence that would decide it no longer exists or was never recorded
  | { status: "backend-unavailable" } // the read failed or isn't deployed
  | { status: "untrusted"; source: "time_zone" }; // computed, but its source isn't trusted yet

const threshold = (badge: string) => CATALOG.find((u): u is BadgeUnit => u.kind === "badge" && u.badge === badge)!.threshold ?? 1;

export const SOURCE_IDS = [
  "badge:masteryOnSchedule", "badge:masteryNoForget", "badge:whirlwind", "badge:friendInviter", "badge:friendWelcome",
  "badge:newYear", "badge:anniversary", "badge:aroundTheClock", "badge:nightOwl", "badge:earlyBird",
] as const;
export type SourceId = (typeof SOURCE_IDS)[number];
const LOCAL_TIME = new Set<SourceId>(["badge:newYear", "badge:anniversary", "badge:aroundTheClock", "badge:nightOwl", "badge:earlyBird"]);

const isFacts = (v: unknown): v is SourceFacts => !!v && typeof v === "object" && (v as { version?: unknown }).version === 1;

// The facts' verdict, before any trust gate.
function verdict(id: SourceId, f: SourceFacts): SourceState {
  const locked = (value?: number, target?: number): SourceState => ({ status: "locked", progress: value === undefined ? null : { value: Math.min(value, target!), target: target! } });
  const gap = (detail: string): SourceState => ({ status: "missing-history", detail });
  // Local time is only known from the first stored zone on.
  const localGap = () => (f.zone_registered ? gap("reviews before your time zone was saved") : gap("no time zone saved yet"));
  switch (id) {
    case "badge:masteryOnSchedule": {
      const t = threshold("masteryOnSchedule");
      if (f.on_schedule_best_days !== null && f.on_schedule_best_days <= t) return { status: "earned" };
      return f.mastered_unlinked + f.mastered_without_start > 0 ? gap("mastered words whose start day is gone") : locked();
    }
    case "badge:masteryNoForget":
      if (f.no_forget_words >= threshold("masteryNoForget")) return { status: "earned" };
      return f.mastered_unlinked > 0 ? gap("mastered words that were deleted") : locked();
    case "badge:whirlwind":
      return f.whirlwind_best >= threshold("whirlwind") ? { status: "earned" } : locked(f.whirlwind_best, threshold("whirlwind"));
    case "badge:friendInviter":
    case "badge:friendWelcome": {
      const n = id === "badge:friendInviter" ? f.invited_friends : f.accepted_friends;
      if (n >= 1) return { status: "earned" };
      return f.unknown_direction_friends > 0 ? gap("friendships from before request direction was recorded") : locked();
    }
    case "badge:nightOwl":
    case "badge:earlyBird":
    case "badge:newYear": {
      const n = id === "badge:nightOwl" ? f.night_reviews : id === "badge:earlyBird" ? f.early_reviews : f.new_year_reviews;
      if (n >= 1) return { status: "earned" };
      return f.zone_registered && f.unzoned_reviews === 0 ? locked() : localGap();
    }
    case "badge:aroundTheClock": {
      const t = threshold("aroundTheClock");
      if (f.local_hours >= t) return { status: "earned" };
      return f.zone_registered && f.unzoned_reviews === 0 ? locked(f.local_hours, t) : localGap();
    }
    case "badge:anniversary":
      if (f.anniversary_reviews >= 1) return { status: "earned" };
      if (!f.anniversary_due) return locked();
      return f.anniversary_zone_known ? locked() : localGap();
  }
}

// For screens: the verdict, then the trust gate (local-time units stay
// "untrusted" until the server's time-zone record is trusted). null facts =
// the read failed or isn't deployed.
export function evaluateSources(facts: unknown, trust: { time_zone: boolean }): Record<SourceId, SourceState> {
  const out = {} as Record<SourceId, SourceState>;
  for (const id of SOURCE_IDS) {
    if (!isFacts(facts)) out[id] = { status: "backend-unavailable" };
    else if (LOCAL_TIME.has(id) && !trust.time_zone) out[id] = { status: "untrusted", source: "time_zone" };
    else out[id] = verdict(id, facts);
  }
  return out;
}

// For achievements-sync: only what the facts prove. Trust isn't applied here:
// achievement_grant refuses gated units itself, so a client can't open a gate.
export function sourcesEarnedIds(facts: unknown): string[] {
  if (!isFacts(facts)) return [];
  return SOURCE_IDS.filter((id) => verdict(id, facts).status === "earned").sort();
}

// The achievements-sync `extra` hook (not wired in). A failure is "missing".
export async function sourcesExtra(user: SupabaseClient): Promise<{ ids: string[]; missing?: "sources" }> {
  try {
    const { data, error } = await user.rpc("my_achievement_sources");
    if (error || !isFacts(data)) return { ids: [], missing: "sources" };
    return { ids: sourcesEarnedIds(data) };
  } catch {
    return { ids: [], missing: "sources" };
  }
}
