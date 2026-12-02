import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, ArrowUpRight, Calendar, ChartColumn, Check, Layers, RefreshCw, Zap } from "lucide-react";

import { leitnerBoxStyles } from "@/components/landing/leitner-box-styles";
import { PageTitle } from "@/components/ui/page-title";
import { fill } from "@/features/i18n/locales";
import { getLandingDictionary } from "@/features/i18n/landing";
import { dateLocale, getPlatformI18n } from "@/features/i18n/platform";
import { plural } from "@/features/i18n/plural";
import { RECALL_DAYS, boxStats } from "@/features/learning/box-stats";
import { getHardWords, getReviewsSince } from "@/features/learning/queries";
import { addDays, utcDay } from "@/features/learning/stats";
import { getMyWords } from "@/features/learning/word-lists";
import { getLearningSettings } from "@/features/settings/profile";
import { createClient } from "@/lib/supabase/server";

const BOXES = [1, 2, 3, 4, 5] as const;

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getPlatformI18n();
  return { title: t.meta.boxes };
}

type Props = { searchParams: Promise<{ box?: string }> };

// The five Leitner boxes; the picked one (the first with words, until one is picked) shows its numbers and its words.
export default async function BoxesPage({ searchParams }: Props) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null; // the platform layout already redirects

  const today = utcDay();
  const [{ settings }, { locale, t }, { box }, reviews, hardWords] = await Promise.all([
    getLearningSettings(),
    getPlatformI18n(),
    searchParams,
    getReviewsSince(supabase, user.id, addDays(today, 1 - RECALL_DAYS)),
    getHardWords(supabase, 50),
  ]);
  const b = t.boxes;
  const boxLabels = getLandingDictionary(locale).how.boxLabels;
  // Words still waiting in the queue (no due date) are in no box yet.
  const words = (await getMyWords(supabase, user.id, settings.translationLanguage)).filter((w) => w.dueOn !== null);
  const inBox = (n: number) => words.filter((w) => w.box === n);
  const selected = BOXES.find((n) => String(n) === box) ?? BOXES.find((n) => inBox(n).length > 0) ?? 1;
  const shown = inBox(selected).sort((x, y) => x.dueOn!.localeCompare(y.dueOn!) || x.lemma.localeCompare(y.lemma));

  const stats = boxStats(shown, reviews, today);
  const hardest = hardWords.find((w) => shown.some((s) => s.id === w.wordId));
  const number = new Intl.NumberFormat(dateLocale(locale));
  const percent = new Intl.NumberFormat(dateLocale(locale), { style: "percent" });
  const tiles = [
    { label: b.total, value: number.format(stats.total), Icon: Layers, tone: "bg-box-3" },
    { label: b.due, value: number.format(stats.due), Icon: Calendar, tone: "bg-box-1" },
    { label: b.recall, value: stats.recall === null ? "—" : percent.format(stats.recall), Icon: RefreshCw, tone: "bg-box-4" },
    { label: b.week, value: number.format(stats.week), Icon: ChartColumn, tone: "bg-box-2" },
  ];

  const tomorrow = addDays(today, 1);
  const dayFormat = new Intl.DateTimeFormat(dateLocale(locale), { day: "numeric", month: "short", timeZone: "UTC" });
  const due = (dueOn: string) =>
    dueOn <= today
      ? { text: b.today, style: "border-line bg-box-3 text-on-box-3" }
      : dueOn === tomorrow
        ? { text: b.tomorrow, style: "border-line bg-box-2 text-on-box" }
        : { text: dayFormat.format(new Date(`${dueOn}T00:00:00Z`)), style: "border-muted/60" };

  const tile = "border-2 border-line bg-surface shadow-brutal-sm";
  const icon = "flex h-12 w-12 shrink-0 items-center justify-center border-[3px] border-line text-on-box shadow-brutal-sm sm:h-14 sm:w-14";

  return (
    <div className="space-y-8">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <PageTitle parent={{ href: "/learn/new-words", label: t.common.learn }}>{b.title}</PageTitle>
      </header>

      <ul className="grid grid-cols-2 gap-4 sm:grid-cols-5">
        {BOXES.map((n) => {
          const active = n === selected;
          const count = inBox(n).length;
          return (
            <li key={n} className={`relative ${n === 5 ? "col-span-2 sm:col-span-1" : ""}`}>
              {active && (
                <svg
                  viewBox="0 0 48 30"
                  aria-hidden="true"
                  className="absolute right-2 bottom-full mb-1 hidden h-6 w-10 fill-none stroke-primary sm:block"
                  strokeWidth={4}
                  strokeLinecap="round"
                >
                  <path d="M6 6 11 24M25 4 22 22M44 12 34 25" />
                </svg>
              )}
              <Link
                href={`/learn/boxes?box=${n}`}
                aria-current={active ? "true" : undefined}
                aria-label={`${fill(t.myWords.box, { box: n })}: ${plural(locale, count, b.count)}`}
                scroll={false}
                className={`flex flex-col items-center border-[3px] border-line p-3 text-center font-black uppercase transition-transform duration-150 motion-reduce:transition-none ${leitnerBoxStyles[n]} ${
                  active ? "outline-4 outline-offset-2 outline-primary" : "shadow-brutal hover:-translate-y-0.5"
                }`}
              >
                <span className="text-sm">{fill(t.myWords.box, { box: n })}</span>
                <span className="font-display text-4xl leading-tight lg:text-5xl">{number.format(count)}</span>
                {/* Its share of all the words in the boxes; the link's label already says the count. */}
                <span aria-hidden="true" className="mt-1 block h-3.5 w-full border-2 border-line bg-[#14181d]">
                  <span
                    className={`block h-full ${leitnerBoxStyles[n]}`}
                    style={{ width: `${words.length > 0 ? (count / words.length) * 100 : 0}%` }}
                  />
                </span>
              </Link>
            </li>
          );
        })}
      </ul>

      <section aria-labelledby="box-heading" className="border-[3px] border-line bg-raised p-4 shadow-brutal sm:p-7">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 id="box-heading" className="flex flex-wrap items-center gap-3 text-2xl font-black uppercase sm:text-3xl">
              <span className={`border-[3px] border-line px-3 py-1 text-base sm:text-xl ${leitnerBoxStyles[selected]}`}>
                {fill(t.myWords.box, { box: selected })}
              </span>
              {boxLabels[selected]}
            </h2>
            <p className="mt-2 font-semibold text-muted">{b.descriptions[selected]}</p>
          </div>
          <span
            className={`inline-flex items-center gap-2 border-[3px] border-line px-3 py-1.5 text-sm font-black shadow-brutal-sm ${leitnerBoxStyles[selected]}`}
          >
            <Check className="h-4 w-4" strokeWidth={3} aria-hidden="true" />
            {b.selected}
          </span>
        </div>

        <dl className="mt-5 grid gap-3 sm:grid-cols-2 sm:gap-4">
          {tiles.map(({ label, value, Icon, tone }) => (
            <div key={label} className={`flex items-center gap-4 p-3 sm:p-4 ${tile}`}>
              <span aria-hidden="true" className={`${icon} ${tone}`}>
                <Icon className="h-6 w-6" />
              </span>
              <div className="flex min-w-0 flex-col-reverse">
                <dt className="text-sm font-semibold text-muted">{label}</dt>
                <dd className="font-display text-2xl leading-tight font-black sm:text-3xl">{value}</dd>
              </div>
            </div>
          ))}
        </dl>

        {hardest && (
          <Link href={`/learn/words/${hardest.wordId}`} className={`group mt-4 flex items-center gap-4 p-3 hover:bg-canvas sm:mt-5 sm:p-4 ${tile}`}>
            <span aria-hidden="true" className={`${icon} bg-box-2`}>
              <Zap className="h-6 w-6" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-xs font-black text-muted uppercase">{b.hardest}</span>
              <span lang="en" className="font-display block text-xl leading-tight font-black wrap-anywhere sm:text-2xl">
                {hardest.lemma}
              </span>
              <span className="block text-sm font-semibold text-muted">{plural(locale, hardest.forgot, t.dashboard.forgotTimes)}</span>
            </span>
            <span aria-hidden="true" className="flex h-11 w-11 shrink-0 items-center justify-center border-2 border-line bg-raised">
              <ArrowUpRight className="h-5 w-5" />
            </span>
          </Link>
        )}

        <div className="mt-7 mb-3 flex flex-wrap items-baseline justify-between gap-2">
          <h3 className="text-lg font-black uppercase sm:text-xl">{b.words}</h3>
          <p className="font-semibold text-muted">{plural(locale, shown.length, b.count)}</p>
        </div>
        {shown.length === 0 ? (
          <p className={`p-4 font-semibold ${tile}`}>{b.empty}</p>
        ) : (
          <ul className={`divide-y-2 divide-line ${tile}`}>
            {shown.map((word) => {
              const { text, style } = due(word.dueOn!);
              return (
                <li key={word.id}>
                  <Link
                    href={`/learn/words/${word.id}`}
                    className="group flex min-h-14 items-center gap-3 px-3 py-2 hover:bg-canvas focus-visible:bg-canvas sm:gap-4 sm:px-5"
                  >
                    <span className="min-w-0 flex-1 sm:grid sm:grid-cols-2 sm:items-baseline sm:gap-4">
                      <span lang="en" className="block font-black wrap-anywhere underline decoration-2 underline-offset-4 group-hover:decoration-mark sm:text-lg">
                        {word.lemma}
                      </span>
                      <span lang={settings.translationLanguage} className="block text-sm font-semibold text-muted sm:text-base">
                        {word.translation}
                      </span>
                    </span>
                    <span className={`shrink-0 border-2 px-2 py-0.5 text-xs font-black whitespace-nowrap uppercase ${style}`}>{text}</span>
                    <ArrowRight
                      className="h-4 w-4 shrink-0 transition-transform duration-200 group-hover:translate-x-1 motion-reduce:transition-none"
                      aria-hidden="true"
                    />
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
