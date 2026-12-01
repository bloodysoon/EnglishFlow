"use server";

import { z } from "zod";

import { CEFR_LEVELS } from "@/features/dictionary/cefr";
import { createClient } from "@/lib/supabase/server";

type Result = { success: true } | { success: false; error: "invalid_data" | "not_signed_in" | "unexpected" };

// A CEFR level, or null for "not sure" (profiles.english_level; the check constraint mirrors this).
const englishLevelSchema = z.enum(CEFR_LEVELS).nullable();

// The learner's English level, for New Words on all levels (and the mobile app's Discover).
// RLS limits the update to their own row, as with the other learning settings.
export async function updateEnglishLevelAction(input: unknown): Promise<Result> {
  const parsed = englishLevelSchema.safeParse(input);
  if (!parsed.success) return { success: false, error: "invalid_data" };

  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return { success: false, error: "not_signed_in" };

    const { data, error } = await supabase
      .from("profiles")
      .update({ english_level: parsed.data, updated_at: new Date().toISOString() })
      .eq("id", user.id)
      .select("id");
    if (error || !data?.length) {
      console.error("[Settings] Saving the English level failed", { code: error?.code, rows: data?.length ?? 0 });
      return { success: false, error: "unexpected" };
    }
    return { success: true };
  } catch {
    return { success: false, error: "unexpected" };
  }
}
