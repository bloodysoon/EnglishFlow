import type { Metadata } from "next";
import { CalendarCheck, Check, HelpCircle, Lock, Swords, Tags, Trophy, Users, type LucideIcon } from "lucide-react";
import { redirect } from "next/navigation";

import { CelebrateOnce } from "@/components/achievements/celebrate-once";
import { DetailDialog } from "@/components/achievements/detail-dialog";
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

  const unlockedText = (s: UnitState) => `✓ ${s.unlockedAt ? fill(a.unlockedOn, { date: day.format(new Date(s.unlockedAt)) }) : a.unlockedLabel}`;
  const statusText = (s: UnitState) =>
    s.status === "unlocked"
      ? unlockedText(s)
      : s.status === "secret"
        ? a.secret
        : s.progress
          ? fill(a.progress, { value: number(s.progress.value), target: number(s.progress.target) })
          : a.locked;
  // A card's press feedback (the card lifts on hover and presses in), off with reduced motion.
  const pressable = "relative transition-transform duration-150 hover:-translate-y-0.5 active:translate-y-0.5 motion-reduce:transform-none motion-reduce:transition-none";
  const progressRow = (label: string, p: { value: number; target: number }) => (
    <div>
      <div className="flex items-baseline justify-between text-xs font-black uppercase">
        <span className="text-muted">{label}</span>
        <span>{fill(a.progress, { value: number(p.value), target: number(p.target) })}</span>
      </div>
      <ProgressBar label={label} value={p.value} max={p.target} tone="bg-primary" className="mt-1.5 h-4 border-[3px]" />
    </div>
  );


  // A milestone track: all its levels in one card (the original milestone card).
  const trackText = (card: TrackCard) => {
    const first = card.levels[0].unit;
    const tr = first.original && a.tracks[card.key as TrackId];
    return tr ? { name: tr.name, goal: tr.goal } : { name: first.name.split(" · ")[0], goal: first.description.split(":")[0] };
  };
  // A track's details: every level with its target and date, and the progress to the next one.
  function TrackDialog({ card }: { card: TrackCard }) {
    const { name, goal } = trackText(card);
    const next = card.next;
    const total = card.levels.length;
    return (
      <DetailDialog label={fill(a.details, { name })} title={name} closeLabel={a.close}>
          <p className="font-semibold text-muted">{goal}</p>
          <p className="text-sm font-black uppercase">{fill(a.tierOf, { tier: card.reached, total })}</p>
          {next && next.status === "locked" && next.progress && progressRow(a.upNext, next.progress)}
          <ol className="space-y-2">
            {card.levels.map((level, i) => (
              <li key={level.unit.id} className="flex items-center gap-3" data-testid="detail-level">
                <span className={`flex h-7 min-w-14 items-center justify-center border-[2px] px-1 text-[11px] font-black ${level.status === "unlocked" ? `border-line ${medalStyles[medalForTier(i + 1)!]}` : "border-dashed border-line/60 text-muted"}`}>
                  {number(level.unit.threshold ?? 0)}
                </span>
                <span className="flex-1 text-sm font-bold">{fill(a.levelN, { n: i + 1 })}</span>
                <span className={`text-xs font-black uppercase ${level.status === "unlocked" ? "" : "text-muted"}`}>{level.status === "unlocked" ? unlockedText(level) : a.locked}</span>
              </li>
            ))}
          </ol>
          {next && next.status === "locked" && next.unit.gated && <p className="text-xs font-semibold text-muted">{a.gateNote}</p>}
      </DetailDialog>
    );
  }
  // A badge's or topic's details (a secret that isn't unlocked says only that it's a secret).
  function UnitDialog({ s, name, description, share }: { s: UnitState; name: string; description: string; share: number | null }) {
    return (
      <DetailDialog label={fill(a.details, { name })} title={name} closeLabel={a.close}>
          <p className="font-semibold">{description}</p>
          <p className="text-sm font-black uppercase">{s.status === "unlocked" ? unlockedText(s) : s.status === "secret" ? a.secret : a.locked}</p>
          {s.status === "locked" && s.progress && progressRow(a.upNext, s.progress)}
          {share !== null && <p className="text-xs font-black uppercase">{fill(a.rarity, { pct: percent(share) })}</p>}
          {s.status === "locked" && s.unit.gated && <p className="text-xs font-semibold text-muted">{a.gateNote}</p>}
      </DetailDialog>
    );
  }
  function TrackCardItem({ card }: { card: TrackCard }) {
    const Icon = trackIcons[card.key as TrackId] ?? categoryIcons[card.levels[0].unit.category] ?? Trophy;
    const { name, goal } = trackText(card);
    const next = card.next;
    const done = next === null;
    const medal = card.reached > 0 ? medalForTier(card.reached) : null;
    const total = card.levels.length;
    return (
      <li className={`flex flex-col bg-raised p-5 ${card_} ${pressable}`} data-testid="achievement-card" data-kind="track" data-ids={card.levels.map((l) => l.unit.id).join(" ")} data-reached={card.reached}>
        <TrackDialog card={card} />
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
              {done ? a.maxed : next.progress ? fill(a.progress, { value: number(next.progress.value), target: number(next.progress.target) }) : a.locked}
            </span>
          </div>
          <ProgressBar
            label={name}
            value={done ? 1 : (next.progress?.value ?? 0)}
            max={done ? 1 : (next.progress?.target ?? 1)}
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
            ? `flex gap-4 p-5 ${card_} ${leitnerBoxStyles[(index % 4) + 1]} ${index % 2 ? "rotate-[0.6deg]" : "-rotate-[0.6deg]"} ${pressable}`
            : `flex gap-4 border-[3px] border-dashed border-line/60 bg-canvas p-5 text-muted ${pressable}`
        }
      >
        <UnitDialog s={s} name={name} description={description} share={share} />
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
          {s.status === "locked" && s.progress && (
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

      {!ledgerAvailable && (
        <p role="status" className="text-sm font-bold" data-testid="achievements-record-unavailable">
          {a.recordUnavailable}
        </p>
      )}

      {/* Up next and the month's challenge: side by side where there's room */}
      <div className="grid gap-6 lg:grid-cols-2">
        <section aria-labelledby="up-next-heading" className={`rise bg-raised p-5 ${card}`} style={riseStyle(1)} data-testid="up-next">
          <h2 id="up-next-heading" className="text-xs font-black tracking-wide text-muted uppercase">
            {a.upNext}
          </h2>
          {c.upNext.length === 0 ? (
            <p className="mt-2 text-sm font-semibold text-muted">{a.upNextNone}</p>
          ) : (
            <ul className="mt-3 space-y-3">
              {c.upNext.map((s) => {
                const Icon = (s.unit.kind === "tier" && trackIcons[s.unit.track as TrackId]) || iconOfUnit(s.unit);
                const { name } = textOf(s.unit);
                const [title, level] = name.split(" · ");
                return (
                  <li key={s.unit.id} data-testid="up-next-row">
                    <div className="flex items-baseline gap-2">
                      <Icon className="h-4 w-4 shrink-0 self-center" aria-hidden="true" />
                      <span className="min-w-0 flex-1 text-sm leading-tight font-black uppercase">
                        {title}
                        {level && <span className="ml-1.5 text-[11px] font-bold whitespace-nowrap text-muted">{level}</span>}
                      </span>
                      <span className="shrink-0 text-xs font-bold whitespace-nowrap text-muted">
                        {number(s.progress!.value)} / {number(s.progress!.target)}
                      </span>
                    </div>
                    <ProgressBar label={name} value={s.progress!.value} max={s.progress!.target} tone="bg-primary" className="mt-1.5 h-3 border-[2px]" />
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <section aria-labelledby="challenge-heading" className={`rise flex flex-col justify-between gap-4 bg-box-2 p-5 text-on-box ${card}`} style={riseStyle(2)} data-testid="monthly-challenge">
          <div className="flex items-center gap-4">
            <span className="flex h-12 w-12 shrink-0 items-center justify-center border-[3px] border-line bg-raised text-fg shadow-brutal-sm">
              <CalendarCheck className="h-6 w-6" aria-hidden="true" />
            </span>
            <div className="min-w-0 flex-1">
              <h2 id="challenge-heading" className="text-xs font-black tracking-wide uppercase">
                {a.challengeTitle}
              </h2>
              <p className="text-lg leading-tight font-black uppercase">
                {fill(a.challenges[current.kind], { target: number(current.target), month: monthName(current.month) })}
              </p>
            </div>
          </div>
          <div>
            <ProgressBar
              label={a.challengeTitle}
              value={Math.min(current.value, current.target)}
              max={current.target}
              tone={current.done ? "bg-box-3" : "bg-primary"}
              className="h-4 border-[3px]"
            />
            <p className="mt-1.5 flex justify-between text-xs font-black uppercase">
              <span>{fill(a.progress, { value: number(current.value), target: number(current.target) })}</span>
              <span>{current.done ? a.challengeDone : fill(a.challengeLeft, { n: number(current.target - current.value) })}</span>
            </p>
          </div>
          {challenges.past.length > 0 && (
            <ul className="flex flex-wrap gap-2" aria-label={a.pastChallenges}>
              {challenges.past.map((c) => (
                <li
                  key={c.month}
                  title={fill(a.challenges[c.kind], { target: number(c.target), month: monthName(c.month) })}
                  className={`inline-flex items-center gap-1 border-[2px] border-line px-2 py-1 text-xs font-black uppercase ${c.done ? "stamp bg-medal-gold" : "border-dashed"}`}
                >
                  {c.done && <Check className="h-3 w-3" strokeWidth={3} aria-hidden="true" />}
                  {new Intl.DateTimeFormat(dateLocale(locale), { month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(`${c.month}-01T00:00:00Z`))}
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      {/* Recently unlocked: the permanent record's latest (dated rows only), the newest featured */}
      <section aria-labelledby="recent-heading" className="rise" style={riseStyle(3)} data-testid="recently-unlocked">
        <h2 id="recent-heading" className="mb-4 text-xl font-black uppercase">
          {a.recent}
        </h2>
        {c.recent.length === 0 ? (
          <p className={`bg-raised p-5 text-sm font-semibold text-muted ${card}`}>{a.recentNone}</p>
        ) : (
          <ul className="grid gap-4 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
            {c.recent.map((s, i) => {
              const featured = i === 0;
              const { name, description } = textOf(s.unit);
              const Icon = (s.unit.kind === "tier" && trackIcons[s.unit.track as TrackId]) || (s.unit.kind === "topic" ? Tags : iconOfUnit(s.unit));
              const tone =
                s.unit.secret ? "bg-medal-gold text-on-box" : s.unit.kind === "tier" ? medalStyles[medalForTier(s.unit.tier!)!] : s.unit.kind === "topic" ? leitnerBoxStyles[3] : leitnerBoxStyles[(i % 4) + 1];
              const track = s.unit.kind === "tier" ? cards.find((k): k is TrackCard => k.kind === "track" && k.key === s.unit.track) : undefined;
              const dialog = track ? <TrackDialog card={track} /> : <UnitDialog s={s} name={name} description={description} share={null} />;
              const date = s.unlockedAt ? day.format(new Date(s.unlockedAt)) : "";
              // "Streak · Level 2 of 7": the name, with the level as a small muted tag (no awkward wrapping).
              const [title, level] = name.split(" · ");
              const levelTag = level && <span className="ml-2 align-middle text-[11px] font-bold whitespace-nowrap opacity-70">{level}</span>;
              return featured ? (
                <li key={s.unit.id} className={`${pressable} lg:row-span-3`} data-testid="recent-card" data-id={s.unit.id} data-featured>
                  {dialog}
                  <CelebrateOnce id={s.unit.id} fresh={isNewUnlock(s, now)}>
                    <div className={`flex h-full items-center gap-5 p-6 ${card_} ${tone}`}>
                      <span className="flex h-20 w-20 shrink-0 items-center justify-center rounded-full border-[3px] border-line bg-raised text-fg shadow-brutal-sm">
                        <Icon className="h-9 w-9" aria-hidden="true" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-2xl leading-tight font-black uppercase">
                          {title}
                          {levelTag}
                          {isNewUnlock(s, now) && newChip}
                        </span>
                        <span className="mt-1 block text-sm font-semibold">{description}</span>
                        <span className="mt-3 block text-[11px] font-black tracking-wider uppercase">✓ {fill(a.unlockedOn, { date })}</span>
                      </span>
                    </div>
                  </CelebrateOnce>
                </li>
              ) : (
                <li key={s.unit.id} className={`flex items-center gap-3 bg-raised p-3 ${card_} ${pressable}`} data-testid="recent-card" data-id={s.unit.id}>
                  {dialog}
                  <span className={`flex h-11 w-11 shrink-0 items-center justify-center border-[3px] border-line ${tone}`}>
                    <Icon className="h-5 w-5" aria-hidden="true" />
                  </span>
                  <span className="min-w-0 flex-1 text-sm leading-tight font-black uppercase">
                    {title}
                    {levelTag}
                    {isNewUnlock(s, now) && newChip}
                  </span>
                  <span className="shrink-0 text-xs font-bold whitespace-nowrap text-muted">{date}</span>
                </li>
              );
            })}
          </ul>
        )}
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
