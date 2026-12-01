import type { ReactNode } from "react";
import { Flame, Pin, Tags, TrendingUp, Trophy } from "lucide-react";

import { badgeIconOf, trackIcons } from "@/components/achievements/icons";
import { frameStyles, medalStyles } from "@/components/achievements/medals";
import { leitnerBoxStyles } from "@/components/landing/leitner-box-styles";
import { TRACK_IDS, TRACKS, type BadgeId } from "@/features/achievements/achievements";
import { CATALOG_BADGES } from "@/features/achievements/catalog";
import { fill, type Locale } from "@/features/i18n/locales";
import { dateLocale, type PlatformDictionary } from "@/features/i18n/platform";
import { currentStreak, type PublicStats } from "@/features/profile/profile";
import { frameForLevel, levelTitle, medalForTier } from "@/features/rewards/levels";

const card = "border-[3px] border-line shadow-brutal";

// The original badges keep their translations; the newer ones use the catalog's own (English) name.
export const badgeNameOf = (id: string, a: PlatformDictionary["achievements"]) =>
  a.badgeList[id as BadgeId]?.name ?? CATALOG_BADGES.get(id)?.name ?? id;

type ProfileCardProps = {
  username: string | null;
  stats: PublicStats;
  today: string;
  locale: Locale;
  t: PlatformDictionary;
};

// Everything a profile shows, the same for the owner and for visitors:
// level, current streak, badges and milestone levels.
export function ProfileCard({ username, stats, today, locale, t }: ProfileCardProps) {
  const a = t.achievements;
  const p = t.profile;
  const pinned = stats.showcase.filter((id) => stats.badges.includes(id));
  // Pinned badges first, in the order the learner chose.
  const badges = [...pinned, ...stats.badges.filter((id) => !pinned.includes(id))];
  const tracks = TRACK_IDS.flatMap((id) => {
    const tier = stats.tracks[id] ?? 0;
    return tier > 0 ? [{ id, tier, total: TRACKS[id].length, reached: TRACKS[id][tier - 1] }] : [];
  });

  return (
    <div className="space-y-8">
      <ProfileHeader username={username} stats={stats} today={today} locale={locale} t={t} />

      <section aria-labelledby="profile-badges">
        <h2 id="profile-badges" className="mb-4 text-xl font-black uppercase">
          {a.badges} <span className="text-muted">· {badges.length}</span>
        </h2>
        {badges.length === 0 ? (
          <p className="font-semibold text-muted">{p.noBadges}</p>
        ) : (
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {badges.map((id, i) => {
              const Icon = badgeIconOf(id, CATALOG_BADGES.get(id)?.category);
              const isPinned = pinned.includes(id);
              return (
                <li
                  key={id}
                  className={`relative flex items-center gap-3 border-[3px] border-line p-3 ${
                    isPinned ? `shadow-brutal ${medalStyles.gold}` : `shadow-brutal-sm ${leitnerBoxStyles[(i % 4) + 1]}`
                  }`}
                >
                  {isPinned && (
                    <Pin
                      className="absolute -top-2.5 -right-2.5 h-6 w-6 rotate-12 border-[2px] border-line bg-raised p-0.5 text-fg"
                      role="img"
                      aria-label={p.showcaseTitle}
                    />
                  )}
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center border-[2px] border-line bg-raised text-fg">
                    <Icon className="h-5 w-5" aria-hidden="true" />
                  </span>
                  <span className="min-w-0 text-sm leading-tight font-black uppercase">{badgeNameOf(id, a)}</span>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {stats.topics.length > 0 && (
        <section aria-labelledby="profile-topics">
          <h2 id="profile-topics" className="mb-4 text-xl font-black uppercase">
            {a.topicTitle} <span className="text-muted">· {stats.topics.length}</span>
          </h2>
          <ul className="flex flex-wrap gap-2">
            {stats.topics.map((topic) => (
              <li
                key={topic}
                className={`inline-flex items-center gap-1.5 whitespace-nowrap border-[2px] border-line px-3 py-1 text-sm font-black uppercase shadow-brutal-sm ${medalStyles.gold}`}
              >
                <Tags className="h-4 w-4" aria-hidden="true" />
                {t.topics[topic]}
              </li>
            ))}
          </ul>
        </section>
      )}

      <section aria-labelledby="profile-milestones">
        <h2 id="profile-milestones" className="mb-4 text-xl font-black uppercase">
          {a.milestones}
        </h2>
        {tracks.length === 0 ? (
          <p className="font-semibold text-muted">{p.noMilestones}</p>
        ) : (
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {tracks.map(({ id, tier, total, reached }) => {
              const Icon = trackIcons[id];
              return (
                <li key={id} className="flex items-center gap-3 border-[3px] border-line bg-raised p-3 shadow-brutal-sm">
                  <span
                    title={a.medals[medalForTier(tier)!]}
                    className={`flex h-10 w-10 shrink-0 items-center justify-center border-[2px] border-line ${medalStyles[medalForTier(tier)!]}`}
                  >
                    <Icon className="h-5 w-5" aria-hidden="true" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm leading-tight font-black uppercase">{a.tracks[id].name}</span>
                    <span className="block text-xs font-bold text-muted">
                      {fill(p.reached, { target: reached.toLocaleString(dateLocale(locale)) })} ·{" "}
                      {fill(a.tierOf, { tier, total })}
                    </span>
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}

type ProfileHeaderProps = {
  username: string | null;
  stats: PublicStats | null; // null: a private profile, the name only
  today: string;
  locale: Locale;
  t: PlatformDictionary;
  meta?: ReactNode; // extra <span>s after the rank, e.g. presence
  actions?: ReactNode; // e.g. a visitor's buttons and ⋯ menu
};

// The player's identity (avatar in its frame, name, rank), their numbers
// (level, streak, achievements) and, for visitors, the actions. The numbers
// are plain text on the hero: only cards and controls get borders and shadows.
export function ProfileHeader({ username, stats, today, locale, t, meta, actions }: ProfileHeaderProps) {
  const a = t.achievements;
  const p = t.profile;
  const f = t.friends;
  // Older snapshots have no equipped title or frame: follow the level.
  const frame = !stats ? null : stats.frame === undefined ? frameForLevel(stats.level) : stats.frame;
  const title = stats && t.rewards.titles[stats.title ?? levelTitle(stats.level).id];
  const n = (v: number) => v.toLocaleString(dateLocale(locale));
  const numbers = stats && [
    { Icon: TrendingUp, value: n(stats.level), label: f.statLevel },
    { Icon: Flame, value: n(currentStreak(stats, today)), label: f.statStreak },
    { Icon: Trophy, value: n(showcaseItems(stats, t).length), label: f.statAchievements },
  ];

  return (
    <section className={`bg-chip p-5 text-on-box sm:p-7 ${card}`}>
      {/* Identity keeps at least 16rem; the actions wrap below it rather than squeeze it. */}
      <div className="flex flex-wrap items-center gap-x-6 gap-y-4">
        <div className="flex min-w-0 flex-[1_1_16rem] items-center gap-4 sm:gap-5">
          <span
            aria-hidden="true"
            title={frame ? fill(p.frame, { medal: a.medals[frame] }) : undefined}
            className={`font-display flex h-16 w-16 shrink-0 items-center justify-center border-[3px] border-line bg-raised text-3xl font-black text-primary uppercase shadow-brutal-sm sm:h-20 sm:w-20 sm:text-4xl ${
              frame ? `outline-[6px] outline-offset-0 outline-solid ${frameStyles[frame]}` : ""
            }`}
          >
            {(username ?? "?").charAt(0)}
          </span>
          <div className="min-w-0 flex-1">
            <h2 title={username ? `@${username}` : undefined} className="truncate text-xl leading-tight font-black tracking-tight sm:text-2xl lg:text-3xl">
              {username ? `@${username}` : p.noUsername}
            </h2>
            {(title || meta) && (
              <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm font-bold sm:text-base">
                {title && (
                  <span>
                    <span className="sr-only">{t.rewards.title}: </span>
                    {title}
                  </span>
                )}
                {meta}
              </p>
            )}
          </div>
        </div>
        {actions && <div className="w-full shrink-0 sm:w-auto">{actions}</div>}
      </div>
      {numbers && (
        <dl className="mt-5 grid grid-cols-3 divide-x-2 divide-line/20 border-t-2 border-line/20 pt-5">
          {numbers.map(({ Icon, value, label }) => (
            <div key={label} className="flex min-w-0 flex-col-reverse items-center px-2 text-center">
              <dt className="mt-1 text-[10px] font-bold uppercase opacity-75 min-[420px]:text-xs min-[420px]:tracking-wide">{label}</dt>
              <dd className="flex items-center gap-1.5 text-2xl leading-none font-black tabular-nums sm:text-3xl">
                <Icon className="h-5 w-5 shrink-0" aria-hidden="true" />
                {value}
              </dd>
            </div>
          ))}
        </dl>
      )}
    </section>
  );
}

// A visitor's glance at the achievements: pinned badges first, then the
// other badges, milestones and topics. Earned ones only, and no secret
// badges; the snapshot has no unlock dates, so none are shown.
function showcaseItems(stats: PublicStats, t: PlatformDictionary) {
  const a = t.achievements;
  const earned = stats.badges.filter((id) => !CATALOG_BADGES.get(id)?.secret);
  const pinned = stats.showcase.filter((id) => earned.includes(id));
  return [
    ...[...pinned, ...earned.filter((id) => !pinned.includes(id))].map((id, i) => ({
      key: `b-${id}`,
      Icon: badgeIconOf(id, CATALOG_BADGES.get(id)?.category),
      name: badgeNameOf(id, a),
      note: a.earned,
      tone: pinned.includes(id) ? medalStyles.gold : leitnerBoxStyles[(i % 4) + 1],
    })),
    ...TRACK_IDS.flatMap((id) => {
      const tier = stats.tracks[id] ?? 0;
      return tier > 0
        ? [{ key: `t-${id}`, Icon: trackIcons[id], name: a.tracks[id].name, note: fill(a.tierOf, { tier, total: TRACKS[id].length }), tone: medalStyles[medalForTier(tier)!] }]
        : [];
    }),
    ...stats.topics.map((topic) => ({ key: `c-${topic}`, Icon: Tags, name: t.topics[topic], note: a.earned, tone: leitnerBoxStyles[3] })),
  ];
}

export function ProfileShowcase({ stats, t, limit = 4 }: { stats: PublicStats | null; t: PlatformDictionary; limit?: number }) {
  const a = t.achievements;
  const items = stats ? showcaseItems(stats, t) : [];

  return (
    <section aria-labelledby="profile-showcase" className={`bg-raised p-5 sm:p-6 ${card}`}>
      <h2 id="profile-showcase" className="text-xl font-black uppercase">
        {a.title}
      </h2>
      {items.length === 0 ? (
        <div className="mt-4 flex items-center gap-4">
          <span aria-hidden="true" className="flex h-12 w-12 shrink-0 items-center justify-center bg-chip text-on-box">
            <Trophy className="h-6 w-6" />
          </span>
          <div className="min-w-0">
            <p className="font-black">{t.friends.noAchievements}</p>
            <p className="text-sm font-semibold text-muted">{t.friends.noAchievementsLead}</p>
          </div>
        </div>
      ) : (
        <ul className="mt-4 grid grid-cols-1 gap-3 min-[380px]:grid-cols-2 lg:grid-cols-4">
          {items.slice(0, limit).map(({ key, Icon, name, note, tone }) => (
            <li key={key} className={`flex min-w-0 items-center gap-3 border-[2px] border-line p-3 ${tone}`}>
              <span className="flex h-10 w-10 shrink-0 items-center justify-center border-[2px] border-line bg-raised text-fg">
                <Icon className="h-5 w-5" aria-hidden="true" />
              </span>
              <span className="min-w-0">
                <span className="block text-sm leading-tight font-black break-words uppercase">{name}</span>
                <span className="mt-0.5 block text-xs font-bold opacity-75">{note}</span>
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
