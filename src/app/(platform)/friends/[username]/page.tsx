import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { cache } from "react";
import { Lock, Swords } from "lucide-react";

import { AddFriendForm } from "@/components/friends/add-friend-form";
import { FriendActions } from "@/components/friends/friend-actions";
import { BackLink } from "@/components/learn/back-link";
import { ProfileHeader, ProfileShowcase } from "@/components/profile/profile-card";
import { ActivityHeatmap } from "@/components/statistics/activity-heatmap";
import { buttonClasses } from "@/components/ui/button";
import { riseStyle } from "@/components/ui/rise";
import { presenceOf } from "@/features/friends/friends";
import { getUserProfile } from "@/features/friends/queries";
import { fill } from "@/features/i18n/locales";
import { dateLocale, getPlatformI18n } from "@/features/i18n/platform";
import { plural } from "@/features/i18n/plural";
import { utcDay } from "@/features/learning/stats";
import { heatmapWeeks } from "@/features/learning/statistics";
import { usernameSchema } from "@/features/profile/profile";
import { createClient } from "@/lib/supabase/server";

type Props = { params: Promise<{ username: string }> };

// Anyone, by username. user_profile() decides what I may see: stats and
// activity for friends or public profiles, online only for friends. Someone
// who blocked me looks like a private stranger. One read per request.
const loadProfile = cache(async (raw: string) => {
  const parsed = usernameSchema.safeParse(raw);
  return parsed.success ? getUserProfile(await createClient(), parsed.data) : null;
});

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const [profile, { t }] = await Promise.all([loadProfile((await params).username), getPlatformI18n()]);
  return { title: profile ? `@${profile.username}` : t.meta.friends };
}

export default async function UserProfilePage({ params }: Props) {
  const [profile, { locale, t }] = await Promise.all([loadProfile((await params).username), getPlatformI18n()]);
  if (!profile) notFound();
  if (profile.kind === "self") redirect("/profile");

  const f = t.friends;
  const today = utcDay();
  const back = <BackLink href="/friends" label={f.back} />;
  const presence = presenceOf(profile);
  const presenceText =
    presence === null
      ? null
      : presence.kind === "online"
        ? f.online
        : fill(f.seenAgo, {
            time: plural(locale, presence.n, { minutes: f.minutes, hours: f.hours, days: t.dashboard.days }[presence.kind]),
          });
  const relation = { friend: null, incoming: f.wantsYou, outgoing: f.requestSent, blocked: f.youBlocked, none: null }[profile.kind];
  const days = profile.days;
  const weeks = heatmapWeeks((days ?? []).map((d) => ({ day: d.day, remembered: d.reviews, forgot: 0, xp: 0 })), today);
  const cells = weeks.flat().filter((c) => c !== null);
  const range = [cells[0]?.day ?? today, cells.at(-1)?.day ?? today];
  const monthYear = (day: string) => new Intl.DateTimeFormat(dateLocale(locale), { month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(`${day}T00:00:00Z`));

  return (
    <div className="w-full space-y-6">
      <div className="rise" style={riseStyle(0)}>
        {back}
      </div>

      {/* .rise keeps a transform, so each card is its own stacking context: lift the hero so its ⋯ menu opens over the cards below. */}
      <div className="rise relative z-10" style={riseStyle(0)}>
        <ProfileHeader
          username={profile.username}
          stats={profile.stats}
          today={today}
          locale={locale}
          t={t}
          meta={
            <>
              {presenceText && (
                <span className="inline-flex items-center gap-1.5">
                  <span
                    aria-hidden="true"
                    className={`h-2.5 w-2.5 rounded-full border-[2px] border-line ${presence?.kind === "online" ? "bg-box-4" : "bg-canvas"}`}
                  />
                  {presenceText}
                </span>
              )}
              {relation && <span className="opacity-75">{relation}</span>}
            </>
          }
          actions={
            <div className="flex items-start gap-2">
              {profile.kind === "friend" && (
                <Link href={`/duels?friend=${encodeURIComponent(profile.username)}`} className={`${buttonClasses({})} flex-1 whitespace-nowrap sm:flex-none`}>
                  <Swords className="h-4 w-4" aria-hidden="true" />
                  {f.challenge}
                </Link>
              )}
              {profile.kind === "none" && (
                <AddFriendForm username={profile.username} t={f} sessionEnded={t.common.sessionEnded} unexpected={t.common.unexpected} />
              )}
              <FriendActions userId={profile.id} username={profile.username} kind={profile.kind} t={f} unexpected={t.common.unexpected} menu />
            </div>
          }
        />
      </div>

      {profile.stats && (
        <div className="rise" style={riseStyle(1)}>
          <ProfileShowcase stats={profile.stats} t={t} />
        </div>
      )}

      {days ? (
        <section
          aria-labelledby="user-activity-heading"
          className="rise border-[3px] border-line bg-raised p-5 shadow-brutal sm:p-6"
          style={riseStyle(2)}
        >
          <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-1">
            <div>
              <h2 id="user-activity-heading" className="text-xl font-black uppercase">
                {t.statistics.activity}
              </h2>
              <p className="mt-0.5 text-sm font-semibold text-muted">{fill(t.statistics.range, { start: monthYear(range[0]), end: monthYear(range[1]) })}</p>
            </div>
            <p className="text-sm font-black">{plural(locale, days.length, t.statistics.activeDays)}</p>
          </div>
          <ActivityHeatmap
            weeks={weeks}
            locale={locale}
            reviewsCount={t.statistics.reviewsCount}
            less={t.statistics.less}
            more={t.statistics.more}
          />
        </section>
      ) : (
        profile.kind !== "blocked" && (
          <p
            className="rise flex items-center gap-3 border-[3px] border-dashed border-line bg-raised p-4 text-sm font-bold text-muted"
            style={riseStyle(2)}
          >
            <Lock className="h-5 w-5 shrink-0" aria-hidden="true" />
            {f.privateProfile}
          </p>
        )
      )}
    </div>
  );
}
