import type { Metadata } from "next";

import { TimelineFeed } from "@/components/timeline/timeline-feed";
import type { FeedDay } from "@/components/timeline/timeline-day-card";
import { riseStyle } from "@/components/ui/rise";
import { PageTitle } from "@/components/ui/page-title";
import { dayUpTo, unlockCatalogId, unlocksByDay } from "@/features/achievements/timeline";
import { duelsByDay } from "@/features/duels/duels";
import { getDuels } from "@/features/duels/queries";
import { friendsByDay } from "@/features/friends/friends";
import { getFriendEvents } from "@/features/friends/queries";
import { fill } from "@/features/i18n/locales";
import { dateLocale, getPlatformI18n } from "@/features/i18n/platform";
import { getDayDetails } from "@/features/learning/day-details";
import { dayFilters, recallChange } from "@/features/learning/day-groups";
import { getTimeline } from "@/features/learning/queries";
import { getLearningSettings } from "@/features/settings/profile";
import { logSupabaseError } from "@/lib/supabase/log-error";
import { createClient } from "@/lib/supabase/server";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getPlatformI18n();
  return { title: t.meta.timeline };
}

// Everything that happened, newest day first: words, reviews and the
// achievements unlocked that day.
export default async function TimelinePage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null; // the platform layout already redirects

  const [learning, friends, duels, { settings }, { locale, t }] = await Promise.all([
    getTimeline(supabase),
    // Friends are extra here: if they fail to load, the timeline still shows.
    getFriendEvents(supabase).catch((error) => {
      logSupabaseError("[Timeline] Loading friends failed", error);
      return [];
    }),
    // shortcut: duels_list returns the last 50 duels; add a paged query once histories grow.
    getDuels(supabase).catch((error) => {
      logSupabaseError("[Timeline] Loading duels failed", error);
      return [];
    }),
    getLearningSettings(),
    getPlatformI18n(),
  ]);
  const newFriends = friendsByDay(friends);
  const duelDays = duelsByDay(duels);
  // A day with only a new friend or a duel gets an empty learning day.
  const days = [
    ...learning,
    ...[...new Set([...newFriends.keys(), ...duelDays.keys()])]
      .filter((d) => !learning.some((l) => l.day === d))
      .map((d) => dayUpTo(d, [])),
  ].sort((a, b) => (a.day < b.day ? 1 : -1));
  const h = t.history;
  const a = t.achievements;
  // Every unlock the replay finds, as on main.
  const unlocks = unlocksByDay(days);
  const date = new Intl.DateTimeFormat(dateLocale(locale), { dateStyle: "full", timeZone: "UTC" });
  const number = (n: number) => n.toLocaleString(dateLocale(locale));

  // The newest day starts open; if its details fail to load, the card offers to retry.
  const newest =
    days.length > 0
      ? await getDayDetails(supabase, user.id, days[0].day, learning, settings.translationLanguage).catch((error) => {
          logSupabaseError("[Timeline] Loading the newest day failed", error);
          return null;
        })
      : null;

  const insight = (day: (typeof days)[number]) => {
    const change = recallChange(days, day);
    if (change === null) return null;
    return change === 0 ? h.same : fill(change > 0 ? h.higher : h.lower, { n: Math.abs(change) });
  };

  const feed = days.map((day, i): FeedDay => {
    const unlocked = unlocks.get(day.day) ?? [];
    const events = [
      ...(newFriends.get(day.day) ?? []).map((f) => ({
        at: f.at,
        kind: "friend" as const,
        label: `@${f.username}`,
      })),
      ...(duelDays.get(day.day) ?? []).map((d) => ({
        at: d.created_at,
        kind: "duel" as const,
        href: `/duels/${d.id}`,
        label: `${d.result ? t.duels.results[d.result] : t.duels.results.draw} · ${fill(t.duels.vs, { name: d.them_username ?? "?" })} ${d.my_score}:${d.their_score}`,
      })),
    ].sort((x, y) => Date.parse(x.at) - Date.parse(y.at));
    return {
      day,
      title: date.format(new Date(`${day.day}T00:00:00Z`)),
      filters: dayFilters(day, unlocked.length, events.length),
      insight: insight(day),
      unlocks: unlocked.map((unlock) => ({
        catalogId: unlockCatalogId(unlock),
        unlock,
        // Same wording as the notification bell.
        heading: unlock.kind === "track" ? t.notifications.newMilestone : t.notifications.newBadge,
        label: unlock.kind === "track" ? `${a.tracks[unlock.id].name} · ${number(unlock.target)}` : a.badgeList[unlock.id].name,
      })),
      events,
      details: i === 0 ? newest : null,
    };
  });

  return (
    <div className="space-y-7">
      <header className="rise" style={riseStyle(0)}>
        <PageTitle>{h.title}</PageTitle>
      </header>

      {days.length === 0 ? (
        <p className="font-semibold text-muted">{h.empty}</p>
      ) : (
        <>
          {/* shortcut: renders every day; page by month once histories get long. */}
          <div className="rise" style={riseStyle(1)}>
            <TimelineFeed
              days={feed}
              locale={locale}
              timeLocale={dateLocale(locale)}
              t={{ history: h, wordPage: t.wordPage, sentenceCheck: t.sentenceCheck, common: t.common, myWords: t.myWords }}
            />
          </div>
        </>
      )}
    </div>
  );
}
