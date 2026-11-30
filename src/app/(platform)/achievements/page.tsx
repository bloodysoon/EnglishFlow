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
  PERFECT_WEEK,
  PHOENIX_FALLS,
  SHARPSHOOTER,
  type BadgeId,
  type TrackId,
} from "@/features/achievements/achievements";
import { CATALOG } from "@/features/achievements/catalog";
import { buildCollection, cardsOf, groupsOf, isNewCard, isNewUnlock, type CatalogUnit, type TrackCard, type UnitState } from "@/features/achievements/collection";
import { getBadgeRarity } from "@/features/achievements/queries";
import { fill } from "@/features/i18n/locales";
import { dateLocale, getPlatformI18n } from "@/features/i18n/platform";
import { getAchievementsAndPublish } from "@/features/profile/queries";
import { monthlyChallenges } from "@/features/rewards/challenges";
import { medalForTier } from "@/features/rewards/levels";
import { TENSES } from "@/features/writing/tenses";
import { createClient } from "@/lib/supabase/server";

const card = "border-[3px] border-line shadow-brutal";
const card_ = card;

// Numbers the badge descriptions mention, from the rules themselves.
const badgeValues: Partial<Record<BadgeId, Record<string, number>>> = {
  comeback: { n: COMEBACK_GAP },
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
  const cards = cardsOf(c);
  const groups = groupsOf(cards);
  // eslint-disable-next-line react-hooks/purity -- a server render: "new" is decided at request time
  const now = Date.now();
  const newChip = (
    <span className="ml-2 inline-block border-[2px] border-line bg-primary px-1.5 py-0.5 align-middle text-[10px] font-black tracking-wider text-on-box uppercase" data-testid="new-chip">
      {a.newLabel}
    </span>
  );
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
  const iconOfUnit = (u: CatalogUnit): LucideIcon =>
    (u.kind === "badge" && u.badge && badgeIcons[u.badge as BadgeId]) || categoryIcons[u.category] || Trophy;

  const statusText = (s: UnitState) =>
    s.status === "unlocked"
      ? `✓ ${s.unlockedAt ? fill(a.unlockedOn, { date: day.format(new Date(s.unlockedAt)) }) : a.unlockedLabel}`
      : s.status === "secret"
        ? a.secret
        : s.hold === "gated"
          ? a.heldGated
          : s.hold === "saving"
            ? a.heldSaving
            : s.unit.gated
              ? a.needsCheck
              : s.progress
              ? fill(a.progress, { value: number(s.progress.value), target: number(s.progress.target) })
              : a.locked;


  // A milestone track: all its levels in one card (the original milestone card).
  const trackText = (card: TrackCard) => {
    const first = card.levels[0].unit;
    const tr = first.original && a.tracks[card.key as TrackId];
    return tr ? { name: tr.name, goal: tr.goal } : { name: first.name.split(" · ")[0], goal: first.description.split(":")[0] };
  };
  function TrackCardItem({ card }: { card: TrackCard }) {
    const Icon = trackIcons[card.key as TrackId] ?? categoryIcons[card.levels[0].unit.category] ?? Trophy;
    const { name, goal } = trackText(card);
    const next = card.next;
    const done = next === null;
    const medal = card.reached > 0 ? medalForTier(card.reached) : null;
    const total = card.levels.length;
    return (
      <li className={`flex flex-col bg-raised p-5 ${card_}`} data-testid="achievement-card" data-kind="track" data-ids={card.levels.map((l) => l.unit.id).join(" ")} data-reached={card.reached}>
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h3 className="text-lg leading-tight font-black uppercase">
              {name}
              {isNewCard(card, now) && newChip}
            </h3>
            <p className="mt-1 text-sm font-semibold text-muted">{goal}</p>
          </div>
          <span
            title={medal ? a.medals[medal] : undefined}
            className={`flex h-11 w-11 shrink-0 items-center justify-center border-[3px] border-line ${medal ? medalStyles[medal] : "bg-canvas text-muted"}`}
          >
            <Icon className="h-5 w-5" aria-hidden="true" />
          </span>
        </div>

        {/* One block per level; recorded levels are stamped in. */}
        <ol className="mt-4 flex flex-wrap gap-1.5" aria-label={fill(a.tierOf, { tier: card.reached, total })}>
          {card.levels.map((level, i) => (
            <li
              key={level.unit.id}
              title={`${number(level.unit.threshold ?? 0)}${level.status === "unlocked" ? ` · ${a.unlockedLabel}` : ""}`}
              data-status={level.status}
              className={`flex h-7 min-w-9 items-center justify-center border-[2px] px-1 text-[10px] font-black ${
                level.status === "unlocked" ? `stamp border-line ${medalStyles[medalForTier(i + 1)!]}` : "border-dashed border-line/60 text-muted"
              }`}
              style={riseStyle(i)}
            >
              {compact(level.unit.threshold ?? 0)}
            </li>
          ))}
        </ol>

        <div className="mt-auto pt-4">
          <div className="flex items-baseline justify-between gap-2 text-xs font-black uppercase">
            <span>{fill(a.tierOf, { tier: card.reached, total })}</span>
            <span className="text-right text-muted">
              {done
                ? a.maxed
                : next.hold === "gated"
                  ? a.heldGated
                  : next.hold === "saving"
                    ? a.heldSaving
                    : next.unit.gated
                      ? a.needsCheck
                      : next.progress
                      ? fill(a.progress, { value: number(next.progress.value), target: number(next.progress.target) })
                      : a.locked}
            </span>
          </div>
          <ProgressBar
            label={name}
            value={done ? 1 : next.progress && next.hold === null ? next.progress.value : 0}
            max={done ? 1 : next.progress && next.hold === null ? next.progress.target : 1}
            tone="bg-primary"
          />
        </div>
      </li>
    );
  }

  // A badge or a topic: the original badge card.
  function SingleCardItem({ s, index }: { s: UnitState; index: number }) {
    const unlocked = s.status === "unlocked";
    const Icon = s.status === "secret" ? HelpCircle : s.unit.kind === "topic" ? Tags : iconOfUnit(s.unit);
    const { name, description } = s.status === "secret" ? { name: a.secret, description: a.secretHint } : textOf(s.unit);
    const share = unlocked && s.unit.kind === "badge" && s.unit.original ? (rarity?.[s.unit.badge!] ?? null) : null;
    return (
      <li
        data-testid="achievement-card"
        data-kind={s.unit.kind}
        data-ids={s.unit.id}
        data-status={s.status}
        className={
          unlocked
            ? `flex gap-4 p-5 ${card_} ${leitnerBoxStyles[(index % 4) + 1]} ${index % 2 ? "rotate-[0.6deg]" : "-rotate-[0.6deg]"}`
            : "flex gap-4 border-[3px] border-dashed border-line/60 bg-canvas p-5 text-muted"
        }
      >
        <span
          className={`stamp flex h-14 w-14 shrink-0 items-center justify-center border-[3px] ${
            unlocked ? "border-line bg-raised text-fg shadow-brutal-sm" : "border-dashed border-line/60"
          }`}
          style={riseStyle(index % 8)}
        >
          {unlocked || s.status === "secret" ? <Icon className="h-7 w-7" aria-hidden="true" /> : <Lock className="h-6 w-6" aria-hidden="true" />}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-lg leading-tight font-black uppercase">
            {name}
            {isNewUnlock(s, now) && newChip}
          </span>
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
  }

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

      {/* Up next: locked, closest to done */}
      <section aria-labelledby="up-next-heading" className={`rise bg-raised p-5 sm:p-6 ${card}`} style={riseStyle(2)}>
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


      {/* Every achievement, grouped as on the original page: badges, milestones, topics */}
      {(
        [
          ["badges", a.badges, groups.badges],
          ["milestones", a.milestones, groups.milestones],
          ["topics", a.topicTitle, groups.topics],
        ] as const
      ).map(([key, title, list], g) => (
        <section key={key} aria-labelledby={`${key}-heading`} className="rise" style={riseStyle(4 + g)} data-testid={`group-${key}`}>
          <h2 id={`${key}-heading`} className="mb-4 text-xl font-black uppercase">
            {title}{" "}
            <span className="text-muted">
              · {list.reduce((n, c) => n + (c.kind === "track" ? c.reached : Number(c.state.status === "unlocked")), 0)}/
              {list.reduce((n, c) => n + (c.kind === "track" ? c.levels.length : 1), 0)}
            </span>
          </h2>
          <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3" data-testid="achievement-grid">
            {list.map((c, i) =>
              c.kind === "track" ? <TrackCardItem key={c.key} card={c} /> : <SingleCardItem key={c.key} s={c.state} index={i} />,
            )}
          </ul>
        </section>
      ))}
    </div>
  );
}

// 1000 → 1k, so seven level blocks fit on one row on phones.
function compact(n: number): string {
  return n >= 1000 ? `${n / 1000}k` : String(n);
}
