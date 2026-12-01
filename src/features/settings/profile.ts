import type { SupabaseClient } from "@supabase/supabase-js";

import { createClient } from "@/lib/supabase/server";
import { getAppSettings, type AppSettings } from "./app-settings";
import { parseEnglishLevel, type CefrLevel } from "@/features/dictionary/cefr";
import { DEFAULT_KNOWN_GOAL, learningSettingsSchema, readNotificationPrefs, type LearningSettings, type NotificationPrefs } from "./schemas";

// Server only. The learner's saved settings plus the app-wide options
// (goal choices, defaults) from the admin panel. Before the learner saves
// anything their row already holds the defaults (column defaults read
// app_settings); a missing row falls back to the defaults as well.
export async function getLearningSettings(): Promise<{ settings: LearningSettings; app: AppSettings }> {
  const supabase = await createClient();
  // Independent round trips, so in parallel; only the profile needs the user.
  const [
    app,
    {
      data: { user },
    },
  ] = await Promise.all([getAppSettings(supabase), supabase.auth.getUser()]);

  const { data } = user
    ? await supabase.from("profiles").select("translation_language, daily_goal, known_goal").eq("id", user.id).maybeSingle()
    : { data: null };

  const saved = learningSettingsSchema.safeParse({
    translationLanguage: data?.translation_language,
    dailyGoal: data?.daily_goal,
    knownGoal: data?.known_goal ?? DEFAULT_KNOWN_GOAL,
  });

  return {
    settings: saved.success
      ? saved.data
      : { translationLanguage: app.defaultTranslationLanguage, dailyGoal: app.defaultDailyGoal, knownGoal: DEFAULT_KNOWN_GOAL },
    app,
  };
}

// Server only. The learner's English level (profiles.english_level); null = not sure / never chosen.
export async function getEnglishLevel(supabase: SupabaseClient, userId: string): Promise<CefrLevel | null> {
  const { data } = await supabase.from("profiles").select("english_level").eq("id", userId).maybeSingle();
  return parseEnglishLevel(data?.english_level);
}

// Server only. Which notifications the bell shows; all on until saved.
export async function getNotificationPrefs(supabase: SupabaseClient, userId: string): Promise<NotificationPrefs> {
  const { data } = await supabase.from("profiles").select("notification_prefs").eq("id", userId).maybeSingle();
  return readNotificationPrefs(data?.notification_prefs);
}
