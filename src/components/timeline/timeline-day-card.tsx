"use client";

import Link from "next/link";
import { useId, useState, useTransition, type ReactNode } from "react";
import {
  ArrowRight,
  Check,
  ChevronDown,
  Layers,
  Lightbulb,
  NotebookPen,
  Plus,
  Repeat,
  Swords,
  Trophy,
  UserPlus,
  Zap,
  type LucideIcon,
} from "lucide-react";

import { badgeIconOf, trackIcons } from "@/components/achievements/icons";
import { leitnerBoxStyles } from "@/components/landing/leitner-box-styles";
import { ProgressBar } from "@/components/ui/progress-bar";
import type { TimelineDay, TimelineWord, Unlock } from "@/features/achievements/timeline";
import { fill, type Locale } from "@/features/i18n/locales";
import { plural } from "@/features/i18n/plural";
import { getDayStepsAction } from "@/features/learning/actions/day-steps.action";
import type { DayDetails } from "@/features/learning/day-details";
import { boxMoves, type Filter } from "@/features/learning/day-groups";
import type { DayStep } from "@/features/learning/queries";
import { accuracyOf, reviewsOf } from "@/features/learning/statistics";
import { TENSE_INFO } from "@/features/writing/tenses";
import type { TimelineLabels } from "./timeline-feed";

// Friends and duels of the day: the page already has them, with their time.
export type DayEvent = { at: string; kind: "friend" | "duel"; label: string; href?: string };

export type FeedDay = {
  day: TimelineDay;
  title: string;
  filters: Filter[];
  insight: string | null;
  unlocks: { catalogId: string; unlock: Unlock; heading: string; label: string }[];
  events: DayEvent[];
  // Loaded by the server for the newest day only; the others load when opened.
  details: DayDetails | null;
};

// A word of a list: from a step of the day, or (until those load, or when the word was removed since) just its name.
type WordRow = { key: string; wordId: string; lemma: string; step: DayStep | null; known: boolean };

function wordRows(steps: DayStep[], samples: TimelineWord[]): WordRow[] {
  const ids = new Set(steps.map((s) => s.wordId));
  return [
    ...steps.map((s, i) => ({ key: `${s.wordId}-${i}`, wordId: s.wordId, lemma: s.lemma, step: s, known: s.known })),
    ...samples
      .filter((w) => !ids.has(w.id))
      .map((w) => ({ key: w.id, wordId: w.id, lemma: w.lemma, step: null, known: w.known === true })),
  ];
}

const tag = "inline-flex items-center border-2 border-line px-1.5 text-xs font-black whitespace-nowrap";

export function TimelineDayCard({
  data: { day, title, insight, unlocks, events, details: loaded },
  startOpen,
  filter,
  locale,
  timeLocale,
  t,
}: {
  data: FeedDay;
  startOpen: boolean;
  filter: Filter;
  locale: Locale;
  timeLocale: string;
  t: TimelineLabels;
}) {
  const [open, setOpen] = useState(startOpen);
  // Content mounts on the first opening and then stays, so its cards stay open too.
  const [seen, setSeen] = useState(startOpen);
  const [details, setDetails] = useState(loaded);
  const [failed, setFailed] = useState(startOpen && !loaded);
  const [pending, startTransition] = useTransition();
  const regionId = useId();

  const h = t.history;
  const w = t.wordPage;
  const number = (n: number) => n.toLocaleString(timeLocale);
  const timeFormat = new Intl.DateTimeFormat(timeLocale, { timeStyle: "short", timeZone: "UTC" });
  const clock = (iso: string) => timeFormat.format(new Date(iso));
  const shows = (f: Filter) => filter === "all" || filter === f;

  const load = () => {
    if (details || pending) return;
    startTransition(async () => {
      try {
        const result = await getDayStepsAction(day.day);
        if (result.success) setDetails(result.details);
        setFailed(!result.success);
      } catch {
        setFailed(true);
      }
    });
  };
  const toggle = () => {
    setOpen(!open);
    setSeen(true);
    if (!open) load();
  };

  const steps = details?.steps ?? [];
  const reviews = reviewsOf(day);
  const recall = accuracyOf(day);
  const reviewSteps = steps.filter((s) => s.kind === "remembered" || s.kind === "forgot");
  const moves = boxMoves(steps);
  const added = wordRows(steps.filter((s) => s.kind === "added"), day.words);
  const known = [
    ...wordRows(steps.filter((s) => s.kind === "known"), day.words.filter((x) => x.known)),
    ...added.filter((r) => r.known),
  ].filter((r, i, list) => list.findIndex((o) => o.wordId === r.wordId) === i);
  const practised = wordRows(steps.filter((s) => s.kind === "practice"), day.practice.words);
  const boxes = [5, 4, 3, 2, 1].filter((box) => day.boxes[box]);
  const friendCount = events.filter((e) => e.kind === "friend").length;

  const boxTag = (box: number) => <span className={`${tag} ${leitnerBoxStyles[box]}`}>{fill(t.myWords.box, { box })}</span>;
  const moveTag = (step: DayStep) =>
    step.from !== undefined &&
    step.to !== undefined && (
      <span className={`${tag} ${leitnerBoxStyles[step.to]}`}>{fill(w.boxMove, { from: step.from, to: step.to })}</span>
    );
  const nowTag = (row: WordRow) =>
    row.known ? (
      <span className={`${tag} bg-box-4 text-on-box`}>{w.statusKnown}</span>
    ) : row.step?.box ? (
      <span className={`${tag} ${leitnerBoxStyles[row.step.box]}`}>{fill(h.nowBox, { box: row.step.box })}</span>
    ) : null;
  const xpText = (step: DayStep) => step.xp > 0 && <span className="text-xs font-black text-muted">+{step.xp} XP</span>;
  const sentence = ({ step }: WordRow) =>
    step?.practice && (
      <span className="mt-1 block">
        <span lang="en" className="block font-semibold wrap-anywhere">
          {step.practice.sentence}
        </span>
        <span className="block text-sm font-semibold text-muted">
          {step.practice.tense && (
            <span lang="en">
              {step.practice.tenseOk ? "✓" : "✗"} {TENSE_INFO[step.practice.tense].name} ·{" "}
            </span>
          )}
          {step.practice.issues.length === 0
            ? t.sentenceCheck.clean
            : plural(locale, step.practice.issues.length, t.sentenceCheck.mistakes)}
        </span>
      </span>
    );

  const list = (rows: WordRow[], total: number, extra: (row: WordRow) => ReactNode, below?: (row: WordRow) => ReactNode) => (
    <>
      {rows.length > 0 && (
        <ul className="max-h-96 divide-y-2 divide-line overflow-y-auto border-2 border-line bg-surface">
          {rows.map((row) => (
            <li key={row.key}>
              <Link
                href={`/learn/words/${row.wordId}`}
                className="group/word flex min-h-12 items-center gap-3 px-3 py-2 hover:bg-canvas focus-visible:bg-canvas focus-visible:-outline-offset-2"
              >
                <span className="min-w-0 flex-1 sm:flex sm:flex-wrap sm:items-baseline sm:gap-x-3">
                  <span lang="en" className="font-black wrap-anywhere underline decoration-2 underline-offset-4 group-hover/word:decoration-mark">
                    {row.lemma}
                  </span>
                  {row.step?.translation && <span className="block text-sm font-semibold text-muted">{row.step.translation}</span>}
                  {below && <span className="block w-full">{below(row)}</span>}
                </span>
                <span className="flex max-w-[55%] shrink-0 flex-wrap items-center justify-end gap-x-2 gap-y-1">
                  {extra(row)}
                  {row.step && (
                    <time dateTime={row.step.at} className="text-xs font-bold text-muted tabular-nums">
                      {clock(row.step.at)}
                    </time>
                  )}
                </span>
                <ArrowRight
                  className="hidden h-4 w-4 shrink-0 transition-transform group-hover/word:translate-x-1 motion-reduce:transition-none sm:block"
                  aria-hidden="true"
                />
              </Link>
            </li>
          ))}
        </ul>
      )}
      {!pending && total > rows.length && (
        <p className="mt-2 text-sm font-semibold text-muted">{fill(h.notListed, { n: number(total - rows.length) })}</p>
      )}
    </>
  );

  const summary: { filter: Filter; Icon: LucideIcon; tone: string; text: string; label: string }[] = [];
  const addSummary = (f: Filter, Icon: LucideIcon, tone: string, n: number, text: string, label: string) => {
    if (n > 0 && shows(f)) summary.push({ filter: f, Icon, tone, text, label });
  };
  addSummary("reviews", Repeat, "bg-box-4 text-on-box", reviews, number(reviews), plural(locale, reviews, h.reviews));
  addSummary("words", Plus, "bg-box-2 text-on-box", day.added, number(day.added), plural(locale, day.added, h.added));
  addSummary(
    "words",
    NotebookPen,
    "bg-box-3 text-on-box-3",
    day.practice.count,
    number(day.practice.count),
    plural(locale, day.practice.count, h.practised),
  );
  addSummary("achievements", Trophy, "bg-chip text-on-box", unlocks.length, number(unlocks.length), `${h.filters.achievements}: ${unlocks.length}`);
  addSummary("social", friendCount > 0 ? UserPlus : Swords, "bg-raised", events.length, number(events.length), `${h.filters.social}: ${events.length}`);
  if (filter === "all" && day.xp > 0) summary.push({ filter: "all", Icon: Zap, tone: "bg-raised", text: `+${number(day.xp)} XP`, label: `+${number(day.xp)} XP` });

  const empty = summary.length === 0 && boxes.length === 0;

  return (
    <>
      <span
        aria-hidden="true"
        className={`absolute top-3.5 -left-[13px] h-[23px] w-[23px] border-[3px] border-line ${unlocks.length > 0 ? "bg-box-2" : reviews > 0 ? "bg-primary" : "bg-raised"}`}
      />
      <h2>
        <button
          type="button"
          onClick={toggle}
          aria-expanded={open}
          aria-controls={regionId}
          className={`flex min-h-13 w-full cursor-pointer items-center gap-3 border-[3px] border-line px-3 py-2 text-left shadow-brutal-sm transition-transform hover:-translate-y-0.5 motion-reduce:transition-none sm:px-4 ${open ? "bg-raised" : "bg-surface"}`}
        >
          <span className="flex min-w-0 flex-1 flex-wrap items-center justify-between gap-x-4 gap-y-2">
            <time dateTime={day.day} className="font-black uppercase sm:text-lg">
              {title}
            </time>
            <span className="flex flex-wrap gap-1.5">
              {summary.map(({ Icon, tone, text, label }) => (
                <span key={label} className={`${tag} gap-1 py-0.5 ${tone}`}>
                  <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                  <span aria-hidden="true">{text}</span>
                  <span className="sr-only">{label}</span>
                </span>
              ))}
            </span>
          </span>
          <ChevronDown
            className={`h-5 w-5 shrink-0 transition-transform duration-300 motion-reduce:transition-none ${open ? "rotate-180" : ""}`}
            aria-hidden="true"
          />
        </button>
      </h2>

      {/* 0fr → 1fr animates to the content's real height, both ways. */}
      <div
        id={regionId}
        inert={!open}
        className={`grid transition-[grid-template-rows,opacity] duration-300 ease-out motion-reduce:transition-none ${
          open ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0"
        }`}
      >
        {/* The padding keeps the hard shadows and focus rings inside the clip. */}
        <div className="-mx-1.5 min-h-0 overflow-hidden">
          {seen && (
            <div className="space-y-3 pt-4 pr-1.5 pb-1.5 pl-1.5">
              <p role="status" className="text-sm font-semibold text-muted empty:hidden">
                {pending ? t.common.loading : ""}
              </p>
              {failed && !pending && (
                <div role="alert" className="flex flex-wrap items-center gap-3 border-[3px] border-line bg-box-1 p-3 font-semibold text-on-box">
                  {t.common.unexpected}
                  <button type="button" onClick={load} className="min-h-11 cursor-pointer border-2 border-line bg-raised px-3 font-black text-fg">
                    {h.retry}
                  </button>
                </div>
              )}
              {empty && <p className="font-semibold text-muted">{h.dayEmpty}</p>}

              {insight && shows("reviews") && (
                <p className="flex items-center gap-2 text-sm font-bold">
                  <Lightbulb className="h-4 w-4 shrink-0" aria-hidden="true" />
                  {insight}
                </p>
              )}

              {reviews > 0 && shows("reviews") && (
                <EventCard
                  Icon={Repeat}
                  tone="bg-box-4 text-on-box"
                  title={h.reviewSummary}
                  meta={`${plural(locale, reviews, h.reviews)} · ${fill(h.remembered, { n: number(day.remembered) })} · ${fill(h.forgot, { n: number(day.forgot) })}`}
                >
                  <p className="text-sm font-semibold text-muted">
                    {h.summaryNote}{" "}
                    {reviewSteps.length === reviews &&
                      fill(h.between, { from: clock(reviewSteps[0].at), to: clock(reviewSteps[reviewSteps.length - 1].at) })}
                  </p>
                  <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                    {[
                      [h.reviewed, number(reviews), "bg-box-4"],
                      [h.answersRemembered, number(day.remembered), "bg-box-3"],
                      [h.answersForgotten, number(day.forgot), "bg-box-1"],
                      [h.xpDay, `+${number(day.xp)}`, "bg-box-4"],
                    ].map(([label, value, tone]) => (
                      <div key={label} className={`flex flex-col-reverse border-2 border-line px-3 py-2 text-on-box ${tone}`}>
                        <dt className="text-xs font-bold">{label}</dt>
                        <dd className="font-display text-2xl leading-tight font-black">{value}</dd>
                      </div>
                    ))}
                  </dl>
                  <div>
                    <p className="flex justify-between text-sm font-black">
                      <span>{h.recall}</span>
                      <span>{recall!.toLocaleString(timeLocale, { style: "percent" })}</span>
                    </p>
                    <ProgressBar label={h.recall} value={day.remembered} max={reviews} tone="bg-box-3" className="mt-1.5 h-4 border-[3px]" />
                  </div>
                  {moves.length > 0 && (
                    <ul aria-label={h.boxMoves} className="flex flex-wrap gap-2">
                      {moves.map((m) => (
                        <li key={`${m.from}-${m.to}`} className={`${tag} py-0.5 ${leitnerBoxStyles[m.to]}`}>
                          {fill(w.boxMove, m)} × {m.count}
                        </li>
                      ))}
                    </ul>
                  )}
                  {details &&
                    list(wordRows(reviewSteps, []), reviews, ({ step }) => (
                      <>
                        {step && (
                          <span className={`${tag} ${step.kind === "forgot" ? "bg-box-1 text-on-box" : "bg-box-3 text-on-box-3"}`}>
                            {w[step.kind]}
                          </span>
                        )}
                        {step && moveTag(step)}
                        {step && xpText(step)}
                      </>
                    ))}
                </EventCard>
              )}

              {boxes.length > 0 && shows("reviews") && (
                <EventCard
                  Icon={Layers}
                  tone="bg-box-3 text-on-box-3"
                  title={h.boxMoves}
                  meta={
                    <span className="flex flex-wrap gap-1.5">
                      {boxes.map((box) => (
                        <span key={box} className={`${tag} ${leitnerBoxStyles[box]}`}>
                          {fill(t.myWords.box, { box })} × {number(day.boxes[box].count)}
                        </span>
                      ))}
                    </span>
                  }
                >
                  {boxes.map((box) => (
                    <section key={box} className="space-y-2">
                      <h3 className="flex flex-wrap items-center gap-2 text-sm font-black">
                        {boxTag(box)}
                        {plural(locale, day.boxes[box].count, box === 5 ? h.mastered : t.common.words)}
                      </h3>
                      {list(
                        wordRows(reviewSteps.filter((s) => s.to === box), day.boxes[box].words),
                        day.boxes[box].count,
                        ({ step }) => step && moveTag(step),
                      )}
                    </section>
                  ))}
                  {/* The bonus for mastering a word is its own event. */}
                  {steps
                    .filter((s) => s.kind === "mastered" && s.xp > 0)
                    .map((s) => (
                      <p key={s.wordId + s.at} className="text-sm font-semibold">
                        {w.mastered}: <span lang="en">{s.lemma}</span> {xpText(s)}
                      </p>
                    ))}
                </EventCard>
              )}

              {day.added > 0 && shows("words") && (
                <EventCard
                  Icon={Plus}
                  tone="bg-box-2 text-on-box"
                  title={plural(locale, day.added, h.added)}
                  meta={day.known > 0 ? plural(locale, day.known, h.known) : null}
                >
                  {list(added, day.added, nowTag)}
                </EventCard>
              )}

              {(day.known > 0 || known.length > 0) && shows("words") && (
                <EventCard
                  Icon={Check}
                  tone="bg-box-3 text-on-box-3"
                  title={h.markedKnown}
                  meta={plural(locale, Math.max(day.known, known.length), t.common.words)}
                >
                  {list(known, day.known, (row) => (
                    <>
                      {nowTag(row)}
                      {row.step && xpText(row.step)}
                    </>
                  ))}
                </EventCard>
              )}

              {day.practice.count > 0 && shows("words") && (
                <EventCard
                  Icon={NotebookPen}
                  tone="bg-box-3 text-on-box-3"
                  title={plural(locale, day.practice.count, h.practised)}
                  meta={fill(h.clean, { n: number(day.practice.clean) })}
                >
                  {list(practised, day.practice.count, () => null, sentence)}
                </EventCard>
              )}

              {shows("achievements") &&
                unlocks.map(({ catalogId, unlock, heading, label }) => {
                  const at = details?.unlockedAt[catalogId];
                  return (
                    <LinkCard
                      key={catalogId}
                      Icon={unlock.kind === "track" ? trackIcons[unlock.id] : badgeIconOf(unlock.id)}
                      tone="bg-chip text-on-box"
                      title={`${heading}: ${label}`}
                      meta={at ? fill(h.unlockTime, { time: clock(at) }) : h.seeAchievements}
                      href="/achievements"
                    />
                  );
                })}

              {shows("social") &&
                events.map((e) => (
                  <LinkCard
                    key={`${e.kind}-${e.at}-${e.label}`}
                    Icon={e.kind === "duel" ? Swords : UserPlus}
                    tone={e.kind === "duel" ? "bg-box-4 text-on-box" : "bg-box-3 text-on-box-3"}
                    title={e.label}
                    meta={`${e.kind === "duel" ? h.duel : h.newFriend} · ${clock(e.at)}`}
                    href={e.href}
                  />
                ))}
            </div>
          )}
        </div>
      </div>
    </>
  );
}

const cardClasses = "border-[3px] border-line bg-raised shadow-brutal-sm";

function CardHead({ Icon, tone, title, meta }: { Icon: LucideIcon; tone: string; title: string; meta: ReactNode }) {
  return (
    <>
      <span aria-hidden="true" className={`flex h-11 w-11 shrink-0 items-center justify-center border-[3px] border-line ${tone}`}>
        <Icon className="h-5 w-5" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block font-black wrap-anywhere">{title}</span>
        {meta && <span className="mt-0.5 block text-sm font-semibold text-muted">{meta}</span>}
      </span>
    </>
  );
}

// An event that unfolds its details right below itself.
function EventCard({ children, ...head }: { Icon: LucideIcon; tone: string; title: string; meta: ReactNode; children: ReactNode }) {
  return (
    <details className={`group ${cardClasses}`}>
      <summary className="flex min-h-16 cursor-pointer list-none items-center gap-3 p-2.5 hover:bg-canvas sm:px-4 [&::-webkit-details-marker]:hidden">
        <CardHead {...head} />
        <ChevronDown className="h-5 w-5 shrink-0 transition-transform group-open:rotate-180 motion-reduce:transition-none" aria-hidden="true" />
      </summary>
      <div className="space-y-4 border-t-[3px] border-line p-3 sm:p-4">{children}</div>
    </details>
  );
}

function LinkCard({ href, ...head }: { Icon: LucideIcon; tone: string; title: string; meta: ReactNode; href?: string }) {
  const classes = `flex min-h-16 items-center gap-3 p-2.5 sm:px-4 ${cardClasses}`;
  if (!href)
    return (
      <div className={classes}>
        <CardHead {...head} />
      </div>
    );
  return (
    <Link href={href} className={`${classes} hover:bg-canvas`}>
      <CardHead {...head} />
      <ArrowRight className="h-5 w-5 shrink-0" aria-hidden="true" />
    </Link>
  );
}
