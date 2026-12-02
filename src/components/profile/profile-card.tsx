import type { ReactNode } from "react";
import { Flame, Pin, Tags, TrendingUp, Trophy, type LucideIcon } from "lucide-react";

import { badgeDescriptionOf, badgeNameOf } from "@/components/achievements/badge-text";
import { DetailDialog } from "@/components/achievements/detail-dialog";
import { badgeIconOf, trackIcons } from "@/components/achievements/icons";
import { medalStyles } from "@/components/achievements/medals";
import { leitnerBoxStyles } from "@/components/landing/leitner-box-styles";
import { DialogButton, FormDialog } from "@/components/profile/form-dialog";
import { buttonClasses } from "@/components/ui/button";
import { ProfileAvatar, TitleRibbon } from "@/components/profile/identity";
import { TRACK_IDS, TRACKS } from "@/features/achievements/achievements";
import { CATALOG_BADGES } from "@/features/achievements/catalog";
import { fill, type Locale } from "@/features/i18n/locales";
import { dateLocale, type PlatformDictionary } from "@/features/i18n/platform";
import { currentStreak, type PublicStats } from "@/features/profile/profile";
import { frameForLevel, levelTitle, medalForTier, type LevelTitleId, type Medal } from "@/features/rewards/levels";

export const profileCard = "border-[3px] border-line bg-raised p-5 shadow-brutal sm:p-6";
export const profileTile = "border-[2px] border-line bg-surface shadow-brutal-sm";
export const profileLink =
  "inline-flex min-h-11 cursor-pointer items-center gap-2 text-sm font-black uppercase underline decoration-2 underline-offset-4 hover:decoration-mark";

// A tile that opens its details lifts on hover and presses in (as on Achievements).
const pressable =
  "relative transition-transform duration-150 hover:-translate-y-0.5 active:translate-y-0.5 motion-reduce:transform-none motion-reduce:transition-none";

const dot = <span className="text-primary">.</span>;

type ProfileCardProps = {
  username: string;
  stats: PublicStats;
  today: string;
  locale: Locale;
  t: PlatformDictionary;
};

// Everything a public profile shows: identity, badges (pinned first), topics and milestones.
export function ProfileCard({ username, stats, today, locale, t }: ProfileCardProps) {
  const a = t.achievements;
  return (
    <div className="space-y-6">
      <ProfileHeader username={username} stats={stats} today={today} locale={locale} t={t} />
      <BadgeTiles ids={stats.badges} pinned={stats.showcase} empty={t.profile.noBadges} t={t} />
      {stats.topics.length > 0 && (
        <section aria-labelledby="profile-topics" className={profileCard}>
          <h2 id="profile-topics" className="mb-4 text-xl font-black uppercase sm:text-2xl">
            {a.topicTitle}
            {dot} <span className="text-base text-muted">{stats.topics.length}</span>
          </h2>
          <ul className="flex flex-wrap gap-2">
            {stats.topics.map((topic) => (
              <li
                key={topic}
                className={`inline-flex items-center gap-1.5 border-[2px] border-line px-3 py-1 text-sm font-black uppercase shadow-brutal-sm ${medalStyles.gold}`}
              >
                <Tags className="h-4 w-4 shrink-0" aria-hidden="true" />
                {t.topics[topic]}
              </li>
            ))}
          </ul>
        </section>
      )}
      <Milestones stats={stats} locale={locale} t={t} />
    </div>
  );
}

type Stat = { Icon: LucideIcon; value: number; label: string };

type ProfileHeroProps = {
  username: string | null;
  frame: Medal | null;
  title: LevelTitleId;
  numbers: Stat[];
  locale: Locale;
  t: PlatformDictionary;
  actions: ReactNode;
  children: ReactNode; // beside the numbers: the XP
};

// The owner's hero: avatar in its frame, name, title, XP and the main numbers.
export function ProfileHero({ username, frame, title, numbers, locale, t, actions, children }: ProfileHeroProps) {
  return (
    <section
      aria-labelledby="profile-name"
      className="flex flex-col gap-6 border-[3px] border-line bg-raised p-5 shadow-brutal sm:flex-row sm:items-center sm:p-7"
    >
      <ProfileAvatar username={username} frame={frame} className="h-24 w-24 text-5xl sm:h-36 sm:w-36 sm:text-7xl" />
      <div className="min-w-0 flex-1 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <h2
              id="profile-name"
              title={username ? `@${username}` : undefined}
              className="truncate text-2xl leading-tight font-black tracking-tight sm:text-4xl"
            >
              {username ? `@${username}` : t.profile.noUsername}
            </h2>
            <div className="mt-2">
              <TitleRibbon label={t.rewards.title} title={t.rewards.titles[title]} />
            </div>
          </div>
          {actions}
        </div>
        <div className="flex flex-col gap-5 xl:flex-row xl:items-end">
          <div className="min-w-0 flex-1">{children}</div>
          <dl className="grid shrink-0 grid-cols-3 divide-x-2 divide-line/30 xl:border-l-2 xl:border-line/30">
            <StatCells numbers={numbers} locale={locale} />
          </dl>
        </div>
      </div>
    </section>
  );
}

function StatCells({ numbers, locale }: { numbers: Stat[]; locale: Locale }) {
  return numbers.map(({ Icon, value, label }) => (
    <div key={label} className="flex min-w-0 flex-col-reverse items-center justify-end px-2 text-center sm:px-5">
      <dt className="mt-1 text-[10px] font-bold text-muted uppercase min-[420px]:text-xs">{label}</dt>
      <dd className="flex items-center gap-2 text-2xl leading-none font-black tabular-nums sm:text-3xl">
        <Icon className="h-6 w-6 shrink-0 text-primary" strokeWidth={2.5} aria-hidden="true" />
        {value.toLocaleString(dateLocale(locale))}
      </dd>
    </div>
  ));
}

type ProfileHeaderProps = {
  username: string;
  stats: PublicStats | null; // null: a private profile, the name only
  today: string;
  locale: Locale;
  t: PlatformDictionary;
  meta?: ReactNode; // beside the name, e.g. presence
  action?: ReactNode; // the main button
  menu?: ReactNode; // the ⋯ menu
};

// Another player's hero: one row where there's room for it, else identity, numbers and the action stacked.
// Their XP and words never leave their account, so the level stands with the numbers.
export function ProfileHeader({ username, stats, today, locale, t, meta, action, menu }: ProfileHeaderProps) {
  const f = t.friends;
  // Older snapshots have no equipped title or frame: follow the level.
  const frame = !stats ? null : stats.frame === undefined ? frameForLevel(stats.level) : stats.frame;
  const numbers = stats && [
    { Icon: TrendingUp, value: stats.level, label: f.statLevel },
    { Icon: Flame, value: currentStreak(stats, today), label: f.statStreak },
    { Icon: Trophy, value: achievementCount(stats), label: f.statAchievements },
  ];
  return (
    <section aria-labelledby="profile-name" className="@container border-[3px] border-line bg-raised p-4 shadow-brutal sm:p-6">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-5 sm:gap-x-4 @min-[60rem]:flex-nowrap">
        <ProfileAvatar username={username} frame={frame} className="h-14 w-14 text-3xl min-[360px]:h-18 min-[360px]:w-18 min-[360px]:text-4xl sm:h-26 sm:w-26 sm:text-6xl" />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <h2
              id="profile-name"
              className={`min-w-0 leading-tight font-black tracking-tight wrap-anywhere ${
                // Up to 20 characters must fit beside the numbers.
                username.length > 9 ? "text-base sm:text-2xl @min-[60rem]:text-base" : "text-xl sm:text-3xl"
              }`}
            >
              @{username}
            </h2>
            {meta && <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm font-bold text-muted">{meta}</p>}
          </div>
          {stats && (
            <div className="mt-2">
              <TitleRibbon label={t.rewards.title} title={t.rewards.titles[stats.title ?? levelTitle(stats.level).id]} />
            </div>
          )}
        </div>
        {menu && <div className="shrink-0 self-start @min-[60rem]:order-last @min-[60rem]:self-center">{menu}</div>}
        {numbers && (
          <dl className="grid w-full grid-cols-3 divide-x-2 divide-line/30 @min-[60rem]:w-auto @min-[60rem]:shrink-0 @min-[60rem]:border-l-2 @min-[60rem]:border-line/30 @min-[60rem]:py-3 @min-[60rem]:[&>div]:px-3">
            <StatCells numbers={numbers} locale={locale} />
          </dl>
        )}
        {action && (
          <div className="w-full @max-[60rem]:[&_form_button]:w-full @min-[60rem]:w-auto @min-[60rem]:shrink-0 @min-[60rem]:border-l-2 @min-[60rem]:border-line/30 @min-[60rem]:py-3 @min-[60rem]:pl-4 [&_p:empty]:hidden">
            {action}
          </div>
        )}
      </div>
    </section>
  );
}

const SHOWN_BADGES = 3;
const SHOWN_MILESTONES = 4;

// "See all": a button and the scrolling dialog it opens.
function SeeAll({ id, title, t, children }: { id: string; title: string; t: PlatformDictionary; children: ReactNode }) {
  return (
    <>
      <DialogButton dialogId={id} className={buttonClasses({ variant: "secondary", size: "compact" })}>
        {t.dashboard.seeAll}
      </DialogButton>
      <FormDialog id={id} title={title} closeLabel={t.achievements.close}>
        <div className="overflow-y-auto overscroll-contain p-4 sm:p-6">{children}</div>
      </FormDialog>
    </>
  );
}

// The first badges (pinned ones first) as hexagon tiles; each opens its description, "See all" the rest.
export function BadgeTiles({
  ids,
  pinned: showcase,
  empty,
  t,
  action,
}: {
  ids: readonly string[];
  pinned: readonly string[];
  empty: string;
  t: PlatformDictionary;
  action?: ReactNode;
}) {
  const a = t.achievements;
  const pinned = showcase.filter((id) => ids.includes(id));
  const badges = [...pinned, ...ids.filter((id) => !pinned.includes(id))];
  const list = (shown: string[]) => (
    <ul className="grid grid-cols-3 gap-3 sm:gap-4">
      {shown.map((id, i) => {
        const Icon = badgeIconOf(id, CATALOG_BADGES.get(id)?.category);
        const name = badgeNameOf(id, a);
        return (
          <li key={id} className={`flex min-w-0 flex-col items-center gap-2 p-3 text-center ${profileTile} ${pressable}`}>
            <DetailDialog label={fill(a.details, { name })} title={name} closeLabel={a.close}>
              <p className="font-semibold">{badgeDescriptionOf(id, a)}</p>
            </DetailDialog>
            {pinned.includes(id) && (
              <Pin className="absolute top-1.5 right-1.5 h-4 w-4 text-muted" role="img" aria-label={t.profile.showcaseTitle} />
            )}
            <span
              className={`flex h-16 w-14 items-center justify-center [clip-path:polygon(50%_0,100%_25%,100%_75%,50%_100%,0_75%,0_25%)] ${leitnerBoxStyles[(i % 4) + 1]}`}
            >
              <Icon className="h-7 w-7" strokeWidth={2.5} aria-hidden="true" />
            </span>
            <span className="max-w-full text-xs leading-tight font-black wrap-break-word sm:text-sm">{name}</span>
          </li>
        );
      })}
    </ul>
  );

  return (
    <section aria-labelledby="badges-heading" className={profileCard}>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <h2 id="badges-heading" className="text-xl font-black uppercase sm:text-2xl">
          {a.badges}
          {dot} <span className="text-base text-muted">{badges.length}</span>
        </h2>
        <div className="flex items-center gap-4">
          {action}
          {badges.length > SHOWN_BADGES && (
            <SeeAll id="all-badges" title={a.badges} t={t}>
              {list(badges)}
            </SeeAll>
          )}
        </div>
      </div>
      {badges.length === 0 ? <p className="font-semibold text-muted">{empty}</p> : list(badges.slice(0, SHOWN_BADGES))}
    </section>
  );
}

// The furthest milestones reached; each opens its description, "See all" the rest.
export function Milestones({ stats, locale, t }: { stats: PublicStats; locale: Locale; t: PlatformDictionary }) {
  const a = t.achievements;
  const p = t.profile;
  const n = (v: number) => v.toLocaleString(dateLocale(locale));
  const milestones = TRACK_IDS.map((id) => ({ id, tier: stats.tracks[id] ?? 0 }))
    .filter(({ tier }) => tier > 0)
    .sort((x, y) => y.tier - x.tier);
  const list = (shown: typeof milestones, columns: string) => (
    <ul className={`grid gap-4 ${columns}`}>
      {shown.map(({ id, tier }) => {
        const Icon = trackIcons[id];
        const medal = medalForTier(tier)!;
        const { name, goal } = a.tracks[id];
        const reached = fill(p.reached, { target: n(TRACKS[id][tier - 1]) });
        const tierOf = fill(a.tierOf, { tier, total: TRACKS[id].length });
        return (
          <li key={id} className={`flex min-w-0 items-center gap-4 p-4 ${profileTile} ${pressable}`}>
            <DetailDialog label={fill(a.details, { name })} title={name} closeLabel={a.close}>
              <p className="font-semibold">{goal}</p>
              <p className="text-sm font-black uppercase">
                {reached} · {tierOf}
              </p>
              <ol className="flex flex-wrap gap-2">
                {TRACKS[id].map((target, i) => (
                  <li
                    key={target}
                    className={`border-[2px] px-2 py-1 text-xs font-black ${
                      i < tier ? `border-line ${medalStyles[medalForTier(i + 1)!]}` : "border-dashed border-line/60 text-muted"
                    }`}
                  >
                    {n(target)}
                    {i < tier && <span className="sr-only"> {a.unlockedLabel}</span>}
                  </li>
                ))}
              </ol>
            </DetailDialog>
            <span
              title={a.medals[medal]}
              className={`flex h-12 w-12 shrink-0 items-center justify-center border-[2px] border-line ${medalStyles[medal]}`}
            >
              <Icon className="h-6 w-6" strokeWidth={2.5} aria-hidden="true" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block leading-tight font-black wrap-break-word uppercase">{name}</span>
              <span className="block text-sm font-semibold text-muted">
                {reached}
                {" · "}
                <span className="whitespace-nowrap">{tierOf}</span>
              </span>
            </span>
          </li>
        );
      })}
    </ul>
  );

  return (
    <section aria-labelledby="milestones-heading" className={profileCard}>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <h2 id="milestones-heading" className="text-xl font-black uppercase sm:text-2xl">
          {a.milestones}
          {dot}
        </h2>
        {milestones.length > SHOWN_MILESTONES && (
          <SeeAll id="all-milestones" title={a.milestones} t={t}>
            {list(milestones, "sm:grid-cols-2")}
          </SeeAll>
        )}
      </div>
      {milestones.length === 0 ? (
        <p className="font-semibold text-muted">{p.noMilestones}</p>
      ) : (
        list(milestones.slice(0, SHOWN_MILESTONES), "sm:grid-cols-2 2xl:grid-cols-4")
      )}
    </section>
  );
}

// Achievements a visitor may know of: earned ones only, and no secret badges.
export function achievementCount(stats: PublicStats): number {
  const badges = stats.badges.filter((id) => !CATALOG_BADGES.get(id)?.secret).length;
  return badges + TRACK_IDS.filter((id) => (stats.tracks[id] ?? 0) > 0).length + stats.topics.length;
}
