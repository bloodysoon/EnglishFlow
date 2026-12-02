import type { SupabaseClient } from "@supabase/supabase-js";

import { unlockCatalogId, unlockTimes, type TimelineDay } from "@/features/achievements/timeline";
import { getDaySteps, type DayStep } from "./queries";

// unlockedAt: when each achievement of the day was reached, by catalog id; null when its moment is not known.
export type DayDetails = { steps: DayStep[]; unlockedAt: Record<string, string | null> };

export async function getDayDetails(
  supabase: SupabaseClient,
  userId: string,
  day: string,
  days: TimelineDay[],
  language: "ru" | "ro" | "id",
): Promise<DayDetails> {
  const steps = await getDaySteps(supabase, userId, day, language);
  return { steps, unlockedAt: Object.fromEntries(unlockTimes(days, day, steps).map(({ unlock, at }) => [unlockCatalogId(unlock), at])) };
}
