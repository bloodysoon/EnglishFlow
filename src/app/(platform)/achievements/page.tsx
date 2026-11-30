import type { Metadata } from "next";
import { CalendarCheck, Check, HelpCircle, Lock, Swords, Tags, Trophy, Users, type LucideIcon } from "lucide-react";
import { redirect } from "next/navigation";

import { badgeIcons, trackIcons } from "@/components/achievements/icons";
import { medalStyles } from "@/components/achievements/medals";
import { leitnerBoxStyles } from "@/components/landing/leitner-box-styles";
import { ProgressBar } from "@/components/ui/progress-bar";
import { riseStyle } from "@/components/ui/rise";
import {
  ADVANCED_MIN,
  CLEAN_SWEEP,
  COMEBACK_GAP,
  FLAWLESS_MIN,
  PERFECT_WEEK,
  PHOENIX_FALLS,
  SHARPSHOOTER,
  type BadgeId,
  type TrackId,
} from "@/features/achievements/achievements";
import { CATALOG } from "@/features/achievements/catalog";
import { buildCollection, type CatalogUnit, type UnitState } from "@/features/achievements/collection";
import { getBadgeRarity } from "@/features/achievements/queries";
import { fill } from "@/features/i18n/locales";
import { dateLocale, getPlatformI18n } from "@/features/i18n/platform";
import { getAchievementsAndPublish } from "@/features/profile/queries";
import { monthlyChallenges } from "@/features/rewards/challenges";
import { medalForTier } from "@/features/rewards/levels";
import { TENSES } from "@/features/writing/tenses";
import { createClient } from "@/lib/supabase/server";

const card = "border-[3px] border-line shadow-brutal";

// Numbers the badge descriptions mention, from the rules themselves.
const badgeValues: Partial<Record<BadgeId, Record<string, number>>> = {
  comeback: { n: COMEBACK_GAP },
  flawless: { n: FLAWLESS_MIN },
  sharpshooter: { pct: SHARPSHOOTER.accuracy * 100, n: SHARPSHOOTER.minReviews },
  advanced: { n: ADVANCED_MIN },
  perfectWeek: { n: PERFECT_WEEK },
  tenseMaster: { n: TENSES.length },
  cleanSweep: { n: CLEAN_SWEEP },
  phoenix: { n: PHOENIX_FALLS },
};

const CATEGORY_ORDER = ["learning", "streaks", "practice", "topics", "duels", "friends", "special", "completionist"] as const;
const categoryIcons: Record<string, LucideIcon> = { duels: Swords, friends: Users, topics: Tags };

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getPlatformI18n();
  return { title: t.meta.achievements };
}

// All 200 achievements, one collection (the same catalog, record and rules as the mobile app): unlocked means
// recorded in the account's permanent record; progress is shown, never counted.
export default async function AchievementsPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const [{ local, record, stats, overview, ledgerAvailable }, { locale, t }, rarity] = await Promise.all([
    getAchievementsAndPublish(supabase, user.id),
    getPlatformI18n(),
    getBadgeRarity(supabase),
  ]);
  const a = t.achievements;
  const number = (n: number) => n.toLocaleString(dateLocale(locale));
  const percent = (share: number) => (share < 0.01 ? "<1" : String(Math.round(share * 100)));
  const day = new Intl.DateTimeFormat(dateLocale(locale), { day: "numeric", month: "short", year: "numeric" });
  const challenges = monthlyChallenges(stats.days, overview.today);
  const monthFormat = new Intl.DateTimeFormat(dateLocale(locale), { month: "long", timeZone: "UTC" });
  const monthName = (month: string) => monthFormat.format(new Date(`${month}-01T00:00:00Z`));
  const current = challenges.current;

  const c = buildCollection(CATALOG, ledgerAvailable ? record.unlockedAt : null, local);
  const categories = CATEGORY_ORDER.filter((cat) => c.byCategory[cat]?.total);

  // The original units keep their translations; the newer ones use the catalog's own (English) text.
  const textOf = (u: CatalogUnit) => {
    if (u.original && u.kind === "badge" && u.badge && a.badgeList[u.badge as BadgeId]) {
      const b = a.badgeList[u.badge as BadgeId];
      return { name: b.name, description: fill(b.description, badgeValues[u.badge as BadgeId] ?? {}) };
    }
    if (u.original && u.kind === "tier" && u.track && a.tracks[u.track as TrackId]) {
      const tr = a.tracks[u.track as TrackId];
      return { name: `${tr.name} · ${fill(a.tierOf, { tier: u.tier!, total: u.tiers! })}`, description: `${tr.goal}: ${number(u.threshold ?? 0)}` };
    }
    if (u.original && u.kind === "topic" && u.topic && t.topics[u.topic as keyof typeof t.topics]) {
      return { name: t.topics[u.topic as keyof typeof t.topics], description: fill(a.topicLead, { n: u.threshold ?? 0 }) };
    }
    return { name: u.name, description: u.description };
  };
  const iconOf = (s: UnitState): LucideIcon => {
    if (s.status === "secret") return HelpCircle;
    if (s.status === "locked") return Lock;
    const u = s.unit;
    if (u.kind === "badge" && u.badge && badgeIcons[u.badge as BadgeId]) return badgeIcons[u.badge as BadgeId];
    if (u.kind === "tier" && u.track && trackIcons[u.track as TrackId]) return trackIcons[u.track as TrackId];
    return categoryIcons[u.category] ?? Trophy;
  };
  const statusText = (s: UnitState) =>
    s.status === "unlocked"
      ? `✓ ${s.unlockedAt ? fill(a.unlockedOn, { date: day.format(new Date(s.unlockedAt)) }) : a.unlockedLabel}`
      : s.status === "secret"
        ? a.secret
        : s.hold === "gated"
          ? a.heldGated
          : s.hold === "saving"
            ? a.heldSaving
            : s.progress
              ? fill(a.progress, { value: number(s.progress.value), target: number(s.progress.target) })
              : a.locked;

  return (
    <div className="space-y-10">
      <header className="rise space-y-3 lg:flex lg:flex-wrap lg:items-baseline lg:gap-x-5 lg:space-y-0" style={riseStyle(0)}>
        <h1 className="text-3xl font-black tracking-tight uppercase sm:text-4xl">
          {a.title}
          <span className="text-primary">.</span>
        </h1>
        <p className="max-w-xl font-semibold text-muted">{a.lead}</p>
      </header>

      {/* The one summary: unlocked of all 200, and by category */}
      <section aria-labelledby="overall-heading" className={`rise bg-chip p-6 text-on-box sm:p-8 ${card}`} style={riseStyle(1)} data-testid="achievements-summary">
        <h2 id="overall-heading" className="text-xs font-black tracking-wide uppercase">
          {a.overall}
        </h2>
        <p className="font-display mt-3 text-4xl font-black tracking-tight sm:text-5xl" data-testid="achievements-count">
          {ledgerAvailable ? c.counts.unlocked : "—"} <span className="text-[0.6em]">/ {c.counts.total}</span>
        </p>
        <p className="mt-1 text-sm font-bold">{fill(a.unlocked, { n: c.counts.unlocked, total: c.counts.total })}</p>
        <ProgressBar label={a.overall} value={c.counts.unlocked} max={c.counts.total} tone="bg-primary" />
        {!ledgerAvailable && (
          <p role="status" className="mt-3 text-sm font-bold">
            {a.recordUnavailable}
          </p>
        )}
        <h3 className="mt-6 text-xs font-black tracking-wide uppercase">{a.byCategory}</h3>
        <ul className="mt-2 grid gap-x-6 gap-y-3 sm:grid-cols-2 lg:grid-cols-4">
          {categories.map((cat) => (
            <li key={cat} data-testid={`category-${cat}`}>
              <a href={`#cat-${cat}`} className="flex items-baseline justify-between gap-2 text-sm font-black uppercase hover:underline">
                <span>{a.categories[cat]}</span>
                <span>
                  {c.byCategory[cat].unlocked}/{c.byCategory[cat].total}
                </span>
              </a>
              <ProgressBar label={a.categories[cat]} value={c.byCategory[cat].unlocked} max={c.byCategory[cat].total} tone="bg-primary" />
            </li>
          ))}
        </ul>
      </section>

      <div className="rise grid gap-6 lg:grid-cols-2" style={riseStyle(2)}>
        {/* Up next: locked, closest to done */}
        <section aria-labelledby="up-next-heading" className={`bg-raised p-5 sm:p-6 ${card}`}>
          <h2 id="up-next-heading" className="text-xl font-black uppercase">
            {a.upNext}
          </h2>
          {c.upNext.length === 0 ? (
            <p className="mt-2 text-sm font-semibold text-muted">{a.upNextNone}</p>
          ) : (
            <ul className="mt-3 space-y-4">
              {c.upNext.map((s) => (
                <li key={s.unit.id}>
                  <p className="text-sm font-black uppercase">{textOf(s.unit).name}</p>
                  <p className="text-xs font-semibold text-muted">{statusText(s)}</p>
                  <ProgressBar label={textOf(s.unit).name} value={s.progress!.value} max={s.progress!.target} tone="bg-primary" />
                </li>
              ))}
            </ul>
          )}
        </section>
        {/* Recently unlocked */}
        <section aria-labelledby="recent-heading" className={`bg-raised p-5 sm:p-6 ${card}`}>
          <h2 id="recent-heading" className="text-xl font-black uppercase">
            {a.recent}
          </h2>
          {c.recent.length === 0 ? (
            <p className="mt-2 text-sm font-semibold text-muted">{a.recentNone}</p>
          ) : (
            <ul className="mt-3 space-y-2">
              {c.recent.map((s) => (
                <li key={s.unit.id} className="flex items-baseline justify-between gap-3">
                  <span className="min-w-0 text-sm font-black uppercase">{textOf(s.unit).name}</span>
                  <span className="shrink-0 text-xs font-bold text-muted">{s.unlockedAt ? day.format(new Date(s.unlockedAt)) : ""}</span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      {/* Monthly challenge */}
      <section aria-labelledby="challenge-heading" className="rise" style={riseStyle(3)}>
        <h2 id="challenge-heading" className="text-xl font-black uppercase">
          {a.challengeTitle}
        </h2>
        <p className="mb-4 text-sm font-semibold text-muted">{a.challengeLead}</p>
        <div className={`flex flex-col gap-4 p-5 sm:p-6 ${card} ${current.done ? "bg-chip text-on-box" : "bg-raised"}`}>
          <div className="flex items-start gap-4">
            <span className="flex h-12 w-12 shrink-0 items-center justify-center border-[3px] border-line bg-box-2 text-on-box">
              <CalendarCheck className="h-6 w-6" aria-hidden="true" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-lg leading-tight font-black uppercase">
                {fill(a.challenges[current.kind], { target: number(current.target), month: monthName(current.month) })}
              </p>
              <p className="mt-1 text-sm font-bold">
                {current.done
                  ? a.challengeDone
                  : `${fill(a.progress, { value: number(current.value), target: number(current.target) })} · ${fill(
                      a.challengeLeft,
                      { n: number(current.target - current.value) },
                    )}`}
              </p>
            </div>
          </div>
          <ProgressBar
            label={a.challengeTitle}
            value={Math.min(current.value, current.target)}
            max={current.target}
            tone={current.done ? "bg-box-3" : "bg-primary"}
          />
          {challenges.past.length > 0 && (
            <div>
              <h3 className="text-xs font-black tracking-wide uppercase">{a.pastChallenges}</h3>
              <ul className="mt-2 flex flex-wrap gap-2">
                {challenges.past.map((c) => (
                  <li
                    key={c.month}
                    title={fill(a.challenges[c.kind], { target: number(c.target), month: monthName(c.month) })}
                    className={`inline-flex items-center gap-1 border-[2px] px-2 py-1 text-xs font-black uppercase ${
                      c.done ? "stamp border-line bg-medal-gold text-on-box" : "border-dashed border-line/60 text-muted"
                    }`}
                  >
                    {c.done && <Check className="h-3 w-3" strokeWidth={3} aria-hidden="true" />}
                    {new Intl.DateTimeFormat(dateLocale(locale), { month: "short", year: "numeric", timeZone: "UTC" }).format(
                      new Date(`${c.month}-01T00:00:00Z`),
                    )}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </section>


      {/* All 200, by category */}
      <section aria-labelledby="all-heading" className="rise space-y-8" style={riseStyle(4)}>
        <div>
          <h2 id="all-heading" className="text-xl font-black uppercase">
            {a.allTitle} <span className="text-muted">· {c.counts.total}</span>
          </h2>
          <p className="text-sm font-semibold text-muted">{a.allLead}</p>
        </div>
        {categories.map((cat) => (
          <section key={cat} id={`cat-${cat}`} aria-labelledby={`cat-${cat}-heading`} className="scroll-mt-24">
            <h3 id={`cat-${cat}-heading`} className="mb-3 flex items-baseline gap-3 text-lg font-black uppercase">
              {a.categories[cat]}
              <span className="text-sm text-muted">
                {c.byCategory[cat].unlocked}/{c.byCategory[cat].total}
              </span>
            </h3>
            <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {c.units
                .filter((s) => s.category === cat)
                .map((s, i) => {
                  const Icon = iconOf(s);
                  const unlocked = s.status === "unlocked";
                  const { name, description } = s.status === "secret" ? { name: a.secret, description: a.secretHint } : textOf(s.unit);
                  const medal = unlocked && s.unit.kind === "tier" ? medalForTier(s.unit.tier!) : null;
                  const share = unlocked && s.unit.kind === "badge" && s.unit.original ? (rarity?.[s.unit.badge!] ?? null) : null;
                  return (
                    <li
                      key={s.unit.id}
                      data-testid="achievement-card"
                      data-id={s.status === "secret" ? undefined : s.unit.id}
                      data-status={s.status}
                      className={
                        unlocked
                          ? `flex gap-4 p-4 ${card} ${leitnerBoxStyles[(i % 4) + 1]}`
                          : "flex gap-4 border-[3px] border-dashed border-line/60 bg-canvas p-4 text-muted"
                      }
                    >
                      <span
                        className={`flex h-12 w-12 shrink-0 items-center justify-center border-[3px] ${
                          unlocked ? `border-line shadow-brutal-sm ${medal ? medalStyles[medal] : "bg-raised text-fg"}` : "border-dashed border-line/60"
                        }`}
                      >
                        <Icon className="h-6 w-6" aria-hidden="true" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block leading-tight font-black uppercase">{name}</span>
                        <span className="mt-1 block text-sm font-semibold">{description}</span>
                        <span className="mt-2 flex flex-wrap gap-x-3 text-[10px] font-black tracking-wider uppercase">
                          <span>{statusText(s)}</span>
                          {share !== null && <span>{fill(a.rarity, { pct: percent(share) })}</span>}
                        </span>
                        {s.status === "locked" && s.progress && s.hold === null && (
                          <ProgressBar label={name} value={s.progress.value} max={s.progress.target} tone="bg-primary" />
                        )}
                      </span>
                    </li>
                  );
                })}
            </ul>
          </section>
        ))}
      </section>
    </div>
  );
}
