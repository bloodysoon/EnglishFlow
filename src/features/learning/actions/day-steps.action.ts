"use server";

import { z } from "zod";

import { getLearningSettings } from "@/features/settings/profile";
import { createClient } from "@/lib/supabase/server";
import { getDayDetails, type DayDetails } from "../day-details";
import { getTimeline } from "../queries";

// The timeline loads a day's events only when the day is opened.
export async function getDayStepsAction(
  day: unknown,
): Promise<
  | { success: true; details: DayDetails }
  | { success: false; error: "invalid_data" | "not_signed_in" | "unexpected" }
> {
  const parsed = z.iso.date().safeParse(day);
  if (!parsed.success) return { success: false, error: "invalid_data" };

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { success: false, error: "not_signed_in" };

  try {
    const [days, { settings }] = await Promise.all([getTimeline(supabase), getLearningSettings()]);
    return { success: true, details: await getDayDetails(supabase, user.id, parsed.data, days, settings.translationLanguage) };
  } catch (error) {
    console.error("getDayStepsAction", error);
    return { success: false, error: "unexpected" };
  }
}
