import type { Metadata } from "next";
import Link from "next/link";
import {
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Flame,
  Headphones,
  Languages,
  Layers3,
  LockKeyhole,
  Sparkles,
  Trophy,
  Zap,
} from "lucide-react";

import { LeitnerCrate } from "@/components/landing/leitner-crate";
import { HardWordList } from "@/components/learn/hard-word-list";
import { buttonClasses } from "@/components/ui/button";
import { ProgressBar } from "@/components/ui/progress-bar";
import { riseStyle } from "@/components/ui/rise";
import { getLandingDictionary } from "@/features/i18n/landing";
import { fill } from "@/features/i18n/locales";
import { dateLocale, getPlatformI18n } from "@/features/i18n/platform";
import { plural } from "@/features/i18n/plural";
import { trackIcons } from "@/components/achievements/icons";
import { medalStyles } from "@/components/achievements/medals";
import { getMyAchievements } from "@/features/achievements/queries";
import { getHardWords, getKnownOnDay } from "@/features/learning/queries";
import {
  XP_BOOST_MAX,
  XP_BOOST_PER_LEVEL,
  xpBoost,
} from "@/features/leitner/xp";
import { closestGoals } from "@/features/rewards/goals";
import {
  ACCENTS,
  FRAME_LEVELS,
  FREEZE_EVERY,
  frameForLevel,
  freezesEarned,
  levelTitle,
  MEDALS,
} from "@/features/rewards/levels";
import { introduceTodaysWords } from "@/features/learning/server";
import { effectiveDailyGoal, getPlan } from "@/features/subscription/plans";
import { LEITNER_BOXES } from "@/features/leitner/boxes";
import { getLearningSettings } from "@/features/settings/profile";
import { createClient } from "@/lib/supabase/server";

const card = "border-[3px] border-line shadow-brutal";

// "Choose your practice" is hidden for now; set to true to show it again (nothing else changes).
const SHOW_PRACTICE = false;

const exercises = [
  {
    key: "vocabulary",
    icon: Layers3,
    tone: "bg-box-5 text-on-box-5",
    href: "/learn/new-words",
  },
  { key: "grammar", icon: BookOpen, tone: "bg-raised text-fg", href: null },
  {
    key: "listening",
    icon: Headphones,
    tone: "bg-box-1 text-on-box",
    href: null,
  },
  {
    key: "translation",
    icon: Languages,
    tone: "bg-box-4 text-on-box",
    href: null,
  },
] as const;

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getPlatformI18n();
  return { title: t.meta.dashboard };
}

export default async function DashboardPage() {
  const supabase = await createClient();
  // Only the counts need today's words introduced first; the rest runs alongside.
  const [
    [{ overview, result }, hardWords, knownToday],
    [{ settings }, plan, { locale, t }],
  ] = await Promise.all([
    introduceTodaysWords(supabase).then(() =>
      Promise.all([getMyAchievements(supabase), getHardWords(supabase)]).then(
        async ([mine, hard]) =>
          [
            mine,
            hard,
            await getKnownOnDay(supabase, mine.overview.today),
          ] as const,
      ),
    ),
    Promise.all([getLearningSettings(), getPlan(supabase), getPlatformI18n()]),
  ]);
  const d = t.dashboard;
  const boxLabels = getLandingDictionary(locale).how.boxLabels;
  const dailyGoal = effectiveDailyGoal(plan, settings.dailyGoal);

  const { level, streak, dueToday, total, mastered, perBox } = overview;
  const newToday = Math.min(overview.introducedToday, dailyGoal);
  const r = t.rewards;
  const a = t.achievements;
  const number = (n: number) => n.toLocaleString(dateLocale(locale));
  // Held levels (reached, waiting for the record) can't be finished by learning more: not a goal.
  const goals = closestGoals(result.tracks.filter((t) => t.hold === null));
  const title = levelTitle(level.level);
  const frame = frameForLevel(level.level);
  const freezesLeft = Math.max(
    0,
    freezesEarned(level.level) - overview.frozenDays.length,
  );
  // The next things a level brings, soonest first.
  const nextRewards = [
    ...(title.nextAt
      ? [{ at: title.nextAt, label: r.titles[levelTitle(title.nextAt).id] }]
      : []),
    ...ACCENTS.filter((c) => c.level > level.level).map((c) => ({
      at: c.level,
      label: `${r.accentTitle}: ${r.accents[c.id]}`,
    })),
    ...MEDALS.filter((m) => FRAME_LEVELS[m] > level.level).map((m) => ({
      at: FRAME_LEVELS[m],
      label: `${r.frameTitle}: ${a.medals[m]}`,
    })),
    {
      at: (Math.floor(level.level / FREEZE_EVERY) + 1) * FREEZE_EVERY,
      label: r.freezes,
    },
  ]
    .sort((x, y) => x.at - y.at)
    .slice(0, 3);

  // Today: the one next step.
  const learning = LEITNER_BOXES.filter(
    ({ box }) => box < LEITNER_BOXES.length,
  ).reduce((n, { box }) => n + (perBox[box] ?? 0), 0);
  const status =
    total === 0
      ? { text: d.statusFirst, cta: d.startLearning, href: "/learn/new-words" }
      : dueToday > 0
        ? { text: d.statusReview, cta: d.reviewNow, href: "/learn/review" }
        : newToday < dailyGoal
          ? { text: d.statusNew, cta: d.learnNew, href: "/learn/new-words" }
          : { text: d.statusDone, cta: d.learnNew, href: "/learn/new-words" };

  return (
    <div className="space-y-10">
      <h1
        className="rise text-3xl font-black tracking-tight uppercase sm:text-4xl"
        style={riseStyle(0)}
      >
        {d.title}
        <span className="text-primary">.</span>
      </h1>

      {/* Today's learning: the day's state, its numbers, the streak, the daily goal and one next step */}
      <section
        aria-labelledby="today-heading"
        className={`rise bg-chip p-6 text-on-box sm:p-8 ${card}`}
        style={riseStyle(1)}
        data-testid="today-learning"
      >
        <div className="flex flex-wrap items-center justify-between gap-x-10 gap-y-6">
          <div className="min-w-0 flex-1 basis-80">
            <div className="flex flex-wrap items-center gap-3">
              <h2
                id="today-heading"
                className="text-xs font-black tracking-wide uppercase"
              >
                {d.todayTitle}
              </h2>
              <span
                className="inline-flex items-center gap-1 border-[2px] border-line bg-box-2 px-2 py-0.5 text-xs font-black uppercase shadow-brutal-sm"
                title={
                  freezesEarned(level.level) > 0
                    ? plural(locale, freezesLeft, r.freezesLeft)
                    : undefined
                }
                data-testid="today-streak"
              >
                <Flame className="h-3.5 w-3.5" aria-hidden="true" />
                <span className="sr-only">{d.streak}:</span>
                {plural(locale, streak, d.days)}
              </span>
            </div>
            <p
              className="mt-3 text-2xl leading-tight font-black uppercase sm:text-4xl"
              data-testid="today-status"
            >
              {status.text}
            </p>
            {/* Today's words: new ones started (against the daily goal) and ones marked as already known */}
            <div className="mt-5 grid max-w-2xl gap-x-8 gap-y-4 sm:grid-cols-2">
              <div
                className="border-l-[3px] border-line pl-3"
                data-testid="today-goal"
                title={fill(d.dailyGoalHint, { goal: dailyGoal })}
              >
                <p className="flex items-baseline justify-between gap-3 text-xs font-black tracking-wide uppercase">
                  {d.newWordsTodayLabel}
                  <Link
                    href="/settings"
                    className="font-black normal-case underline decoration-2 underline-offset-2 hover:decoration-mark"
                  >
                    {d.changeGoal}
                  </Link>
                </p>
                <p className="font-display mt-1 text-2xl font-black">
                  {newToday} / {dailyGoal}
                </p>
                <ProgressBar
                  label={fill(d.dailyGoalHint, { goal: dailyGoal })}
                  value={newToday}
                  max={dailyGoal}
                  tone="bg-primary"
                  className="mt-1 h-2.5 border-[2px]"
                />
              </div>
              <div
                className="border-l-[3px] border-line pl-3"
                data-testid="today-known"
                title={d.knownTodayHint}
              >
                <p className="text-xs font-black tracking-wide uppercase">
                  {d.knownTodayLabel}
                </p>
                <p className="font-display mt-1 text-2xl font-black">
                  {knownToday === null ? "–" : number(knownToday)} /{" "}
                  {settings.knownGoal}
                </p>
                <ProgressBar
                  label={d.knownTodayHint}
                  value={Math.min(knownToday ?? 0, settings.knownGoal)}
                  max={settings.knownGoal}
                  tone="bg-primary"
                  className="mt-1 h-2.5 border-[2px]"
                />
              </div>
            </div>
          </div>
          <Link
            href={status.href}
            className={buttonClasses({
              size: "lg",
              className: "group shrink-0",
            })}
            data-testid="today-action"
          >
            {status.cta}
            <ArrowRight
              className="h-5 w-5 transition-transform duration-200 group-hover:translate-x-1 motion-reduce:transition-none"
              aria-hidden="true"
            />
          </Link>
        </div>
      </section>

      {/* Words: due, learning, known, mastered */}
      <section
        aria-labelledby="progress-heading"
        className="rise"
        style={riseStyle(2)}
      >
        <h2 id="progress-heading" className="sr-only">
          {d.progress}
        </h2>
        <dl
          className="grid grid-cols-2 gap-3 lg:grid-cols-4"
          data-testid="word-stats"
        >
          {[
            {
              key: "due",
              label: d.reviewsDue,
              value: number(dueToday),
              hint: d.dueHint,
              Icon: Layers3,
              tone: "bg-box-1",
            },
            {
              key: "learning",
              label: d.learningWords,
              value: number(learning),
              hint: d.learningHint,
              Icon: BookOpen,
              tone: "bg-box-2",
            },
            {
              key: "known",
              label: d.known,
              value: number(overview.known),
              hint: null,
              Icon: CheckCircle2,
              tone: "bg-box-4",
            },
            {
              key: "mastered",
              label: d.mastered,
              value: `${number(mastered)} / ${number(total)}`,
              hint: fill(d.inBox, { box: LEITNER_BOXES.length }),
              Icon: Trophy,
              tone: "bg-box-3",
            },
          ].map(({ key, label, value, hint, Icon, tone }) => (
            <div
              key={key}
              className={`flex items-start gap-3 bg-raised p-4 ${card}`}
              data-testid={`stat-${key}`}
            >
              <span
                className={`hidden h-10 w-10 shrink-0 items-center justify-center border-[2px] border-line text-on-box sm:flex ${tone}`}
              >
                <Icon className="h-5 w-5" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <dt className="text-xs font-black tracking-wide uppercase">
                  {label}
                </dt>
                <dd className="font-display text-2xl font-black sm:text-3xl">
                  {value}
                </dd>
                <dd className="text-xs font-semibold text-muted">
                  {key === "known" ? (
                    <Link
                      href="/learn/known"
                      className="underline decoration-2 underline-offset-2 hover:decoration-mark"
                    >
                      {d.knownHint}
                    </Link>
                  ) : (
                    hint
                  )}
                </dd>
              </div>
            </div>
          ))}
        </dl>
      </section>

      {/* Progress: the learner level next to the milestones closest to done */}
      <div className="grid gap-5 lg:grid-cols-2">
        <article
          className={`flex flex-col bg-raised p-5 sm:p-6 ${card}`}
          data-testid="level-card"
        >
          <div className="flex items-center gap-4">
            <span className="font-display flex h-14 w-14 shrink-0 items-center justify-center rounded-full border-[3px] border-line bg-medal-gold text-2xl font-black text-on-box shadow-brutal-sm">
              {level.level}
            </span>
            <div className="min-w-0 flex-1">
              <h2 className="text-xs font-black tracking-wide text-muted uppercase">
                {d.learnerLevel}
              </h2>
              <p className="mt-0.5 flex flex-wrap items-center gap-2 text-lg leading-tight font-black uppercase">
                {fill(d.level, { level: level.level })}
                <span
                  className={`border-[2px] border-line px-2 py-0.5 text-xs font-black ${frame ? medalStyles[frame] : "bg-chip text-on-box"}`}
                >
                  <span className="sr-only">{r.title}:</span>
                  {r.titles[title.id]}
                </span>
              </p>
            </div>
            <span
              className="hidden shrink-0 items-center gap-1 text-xs font-black uppercase sm:inline-flex"
              title={fill(r.xpBoostHint, {
                max: Math.round(XP_BOOST_MAX * 100),
                cap: 1 + Math.round(XP_BOOST_MAX / XP_BOOST_PER_LEVEL),
              })}
            >
              <Zap className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
              {fill(r.xpBoost, { pct: Math.round(xpBoost(level.level) * 100) })}
            </span>
          </div>
          <ProgressBar
            label={d.nextLevelProgress}
            value={level.xpIntoLevel}
            max={level.xpForNextLevel}
            tone="bg-primary"
            className="mt-5 h-3 border-[2px]"
          />
          <p className="mt-1.5 flex justify-between gap-3 text-xs font-bold text-muted">
            <span>
              {number(level.xpIntoLevel)} / {number(level.xpForNextLevel)} XP
            </span>
            <span>
              {fill(d.xpToLevel, {
                xp: number(level.xpForNextLevel - level.xpIntoLevel),
                level: level.level + 1,
              })}
            </span>
          </p>
          {nextRewards.length > 0 && (
            <div className="mt-auto pt-5">
              <h3 className="text-xs font-black tracking-wide text-muted uppercase">
                {r.rewardsTitle}
              </h3>
              <ul className="mt-2 flex flex-wrap gap-2">
                {nextRewards.map((reward) => (
                  <li
                    key={`${reward.at}-${reward.label}`}
                    className="inline-flex items-center gap-1.5 border-[2px] border-line bg-canvas px-2 py-1 text-xs font-bold"
                  >
                    <span className="font-black uppercase">
                      {fill(r.unlocksAt, { level: reward.at })}
                    </span>
                    {reward.label}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </article>

        {/* Almost there: the milestones closest to their next level, in one panel */}
        {goals.length > 0 && (
          <section
            aria-labelledby="goals-heading"
            className={`bg-raised p-5 sm:p-6 ${card}`}
            data-testid="almost-there"
          >
            <div className="flex items-baseline justify-between gap-4">
              <h2
                id="goals-heading"
                className="text-xs font-black tracking-wide text-muted uppercase"
              >
                {r.almostThere}
              </h2>
              <Link
                href="/achievements"
                className="inline-flex min-h-11 items-center text-xs font-black uppercase underline decoration-2 underline-offset-4 hover:decoration-mark"
              >
                {d.seeAll}
              </Link>
            </div>
            <ul className="mt-1 space-y-4">
              {goals.map((goal) => {
                const Icon = trackIcons[goal.id];
                return (
                  <li key={goal.id}>
                    <div className="flex items-center gap-2.5">
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center border-[2px] border-line bg-box-2 text-on-box">
                        <Icon className="h-4 w-4" aria-hidden="true" />
                      </span>
                      <span className="min-w-0 flex-1 text-sm leading-tight font-black uppercase">
                        {a.tracks[goal.id].name}
                        <span className="ml-1.5 text-[11px] font-bold whitespace-nowrap text-muted">
                          {fill(a.tierOf, {
                            tier: goal.tier + 1,
                            total: goal.targets.length,
                          })}
                        </span>
                      </span>
                      <span className="shrink-0 text-xs font-bold whitespace-nowrap text-muted">
                        {number(goal.value)} / {number(goal.next!)}
                      </span>
                    </div>
                    <ProgressBar
                      label={a.tracks[goal.id].name}
                      value={Math.round(goal.toNext * 100)}
                      max={100}
                      tone="bg-primary"
                      className="mt-1.5 h-3 border-[2px]"
                    />
                  </li>
                );
              })}
            </ul>
          </section>
        )}
      </div>

      {/* The boxes (one card, the five illustrations across its whole width), then the words that need attention */}
      <div className="space-y-8">
        <section
          aria-labelledby="boxes-heading"
          className={`bg-raised p-5 sm:p-6 ${card}`}
          data-testid="boxes-panel"
        >
          <div className="flex items-baseline justify-between gap-4">
            <h2
              id="boxes-heading"
              className="text-xs font-black tracking-wide text-muted uppercase"
            >
              {d.boxes}
            </h2>
            <Link
              href="/learn/boxes"
              className="inline-flex min-h-11 items-center text-xs font-black uppercase underline decoration-2 underline-offset-4 hover:decoration-mark"
            >
              {d.seeAll}
            </Link>
          </div>
          <ol className="grid grid-cols-5 gap-2 pb-3 sm:gap-4 sm:pb-5 lg:gap-6">
            {LEITNER_BOXES.map(({ box }) => {
              const count = perBox[box] ?? 0;
              return (
                <li key={box} className="flex min-w-0 flex-col">
                  {/* Each box opens its words (the Boxes page, filtered to it) */}
                  <Link
                    href={`/learn/boxes?box=${box}`}
                    aria-label={`${fill(d.box, { box })}: ${count} · ${boxLabels[box]}`}
                    className="block transition-transform duration-200 hover:-translate-y-1 focus-visible:outline-4 focus-visible:outline-offset-4 focus-visible:outline-primary motion-reduce:transition-none"
                  >
                    <LeitnerCrate
                      box={box}
                      className="flex-col items-center px-1 py-6 sm:py-10 lg:py-12"
                      open={count > 0}
                      // Words in the box peek out of its open mouth.
                      inside={
                        count > 0 && (
                          <span className="absolute inset-x-0 bottom-[calc(100%-1rem)] mx-auto h-9 w-3/5 -rotate-3 border-2 border-line bg-raised shadow-brutal-sm" />
                        )
                      }
                    >
                      <span className="text-[10px] font-black tracking-wider uppercase sm:text-xs">
                        {fill(d.box, { box })}
                      </span>
                      <span className="font-display text-3xl font-black sm:text-5xl lg:text-6xl">
                        {count}
                      </span>
                      <span className="hidden text-center text-xs leading-tight font-bold sm:block">
                        {boxLabels[box]}
                      </span>
                    </LeitnerCrate>
                  </Link>
                </li>
              );
            })}
          </ol>
          {overview.queued > 0 && (
            <p className="mt-4 text-xs font-semibold text-muted">
              {plural(locale, overview.queued, d.queued)}
            </p>
          )}
        </section>

        {/* Hardest words: shown only once some word has been forgotten twice */}
        {hardWords.length > 0 && (
          <section
            aria-labelledby="hard-words-heading"
            className={`bg-raised p-5 sm:p-6 ${card}`}
            data-testid="hard-words-panel"
          >
            <div className="flex items-baseline justify-between gap-4">
              <h2
                id="hard-words-heading"
                className="text-xs font-black tracking-wide text-muted uppercase"
              >
                {d.hardWords}
              </h2>
              <Link
                href="/learn/hard-words"
                className="inline-flex min-h-11 items-center text-xs font-black uppercase underline decoration-2 underline-offset-4 hover:decoration-mark"
              >
                {d.seeAll}
              </Link>
            </div>
            <HardWordList words={hardWords} locale={locale} d={d} bare />
          </section>
        )}
      </div>

      {/* Learning modules: hidden for now (SHOW_PRACTICE), kept as is to restore later */}
      {SHOW_PRACTICE && (
        <section aria-labelledby="practice-heading">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <h2 id="practice-heading" className="text-xl font-black uppercase">
              {d.practice}
            </h2>
            <span className="text-xs font-bold text-muted uppercase">
              {d.moreSoon}
            </span>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            {exercises.map(({ key, icon: Icon, tone, href }) => {
              const { title, description } = d.exercises[key];
              const body = (
                <>
                  <div className="flex items-start justify-between gap-3">
                    <Icon className="h-9 w-9" aria-hidden="true" />
                    {!href && (
                      <span className="inline-flex items-center gap-1 border-[2px] border-line bg-raised px-2 py-1 text-[10px] font-black text-fg uppercase">
                        <LockKeyhole className="h-3 w-3" aria-hidden="true" />
                        {d.comingSoon}
                      </span>
                    )}
                  </div>
                  <h3 className="mt-5 text-2xl font-black uppercase">
                    {title}
                  </h3>
                  <p className="mt-2 max-w-sm text-sm font-medium">
                    {description}
                  </p>
                  <div className="mt-auto pt-5">
                    {href ? (
                      <span className="inline-flex items-center gap-2 text-sm font-black uppercase">
                        <CheckCircle2 className="h-4 w-4" aria-hidden="true" />{" "}
                        {d.open}
                        <ArrowRight
                          className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-1"
                          aria-hidden="true"
                        />
                      </span>
                    ) : (
                      <span className="text-xs font-black uppercase">
                        {d.inDevelopment}
                      </span>
                    )}
                  </div>
                </>
              );

              return href ? (
                <Link
                  key={key}
                  href={href}
                  className={`lift-safe group flex min-h-56 flex-col p-6 transition-[transform,box-shadow] duration-200 hover:-translate-y-0.5 hover:shadow-brutal-lg motion-reduce:transition-none ${card} ${tone}`}
                >
                  {body}
                </Link>
              ) : (
                <article
                  key={key}
                  className={`flex min-h-56 flex-col p-6 ${card} ${tone}`}
                >
                  {body}
                </article>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}
