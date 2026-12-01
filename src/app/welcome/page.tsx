import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { WelcomeForm } from "@/components/profile/welcome-form";
import { LogoLink } from "@/components/ui/logo-link";
import { logoutAction } from "@/features/auth/actions/logout.action";
import { getPlatformI18n } from "@/features/i18n/platform";
import { TOPICS } from "@/features/dictionary/topics";
import { getTopicsInUse } from "@/features/learning/queries";
import { getLearningSettings } from "@/features/settings/profile";
import {
  effectiveDailyGoal,
  getPlan,
  maxDailyGoal,
} from "@/features/subscription/plans";
import { createClient } from "@/lib/supabase/server";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getPlatformI18n();
  return { title: t.welcome.title };
}

// First-run setup after sign-up: the platform layout sends learners here until
// they have a nickname (saved on the last step). Outside (platform) so that redirect cannot loop.
export default async function WelcomePage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const [{ data }, { locale, t }, { settings, app }, plan, inUse] =
    await Promise.all([
      supabase
        .from("profiles")
        .select("username, display_name")
        .eq("id", user.id)
        .maybeSingle(),
      getPlatformI18n(),
      getLearningSettings(),
      getPlan(supabase),
      // No topics step content if this fails: the learner can skip it.
      getTopicsInUse(supabase).catch((): string[] => []),
    ]);
  // Setup is done once there is a nickname: returning learners never see it again.
  if (data?.username) redirect("/dashboard");

  // A nickname suggestion from the account (Google name or email), when it fits the rules.
  const suggestion = String(
    data?.display_name || user.email?.split("@")[0] || "",
  )
    .toLowerCase()
    .replace(/[^a-z0-9_]/g, "")
    .slice(0, 20);

  return (
    <div
      lang={locale}
      className="flex min-h-dvh flex-col bg-canvas pt-[env(safe-area-inset-top)] text-fg"
    >
      <header className="flex items-center justify-between gap-3 border-b-[3px] border-line px-4 py-5 sm:px-8 lg:px-10">
        <LogoLink />
        <form action={logoutAction}>
          <button
            type="submit"
            className="min-h-11 cursor-pointer text-sm font-black uppercase underline-offset-4 hover:underline"
          >
            {t.nav.logOut}
          </button>
        </form>
      </header>

      <main className="flex flex-1 items-center justify-center px-4 py-10 sm:px-8">
        <WelcomeForm
          locale={locale}
          suggestedName={suggestion.length >= 3 ? suggestion : ""}
          learning={settings}
          goalOptions={app.dailyGoalOptions.filter(
            (g) => effectiveDailyGoal(plan, g) === g,
          )}
          maxGoal={maxDailyGoal(plan)}
          topicsInUse={TOPICS.filter((topic) => inUse.includes(topic))}
          t={{
            welcome: t.welcome,
            profile: t.profile,
            settings: t.settings,
            common: t.common,
            dashboard: t.dashboard,
            topics: t.topics,
          }}
        />
      </main>
    </div>
  );
}
