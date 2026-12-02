import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Calendar, Layers, Repeat } from "lucide-react";
import { z } from "zod";

import { leitnerBoxStyles } from "@/components/landing/leitner-box-styles";
import { SentenceCheck } from "@/components/learn/sentence-check";
import { WordExample, WordHead, WordTranslation } from "@/components/learn/word-card";
import { riseStyle } from "@/components/ui/rise";
import { PageTitle } from "@/components/ui/page-title";
import { fill } from "@/features/i18n/locales";
import { dateLocale, getPlatformI18n } from "@/features/i18n/platform";
import { plural } from "@/features/i18n/plural";
import { getWordHistory } from "@/features/learning/queries";
import { utcDay } from "@/features/learning/stats";
import { withPractice } from "@/features/learning/timeline";
import { getLearningSettings } from "@/features/settings/profile";
import { getPracticeHistory } from "@/features/writing/history";
import { TENSE_INFO } from "@/features/writing/tenses";
import { createClient } from "@/lib/supabase/server";

type Props = { params: Promise<{ id: string }> };

// My own copy of the word, or nothing: RLS and the user filter keep other learners' words out.
async function loadWord(params: Props["params"]) {
  const id = z.uuid().safeParse((await params).id);
  if (!id.success) return null;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  return user ? getWordHistory(supabase, user.id, id.data) : null;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const [word, { t }] = await Promise.all([loadWord(params), getPlatformI18n()]);
  return { title: word?.card.lemma ?? t.meta.myWords };
}

// One word: what it means, where it stands now, and everything that happened to it.
export default async function WordPage({ params }: Props) {
  const [word, { settings }, { locale, t }] = await Promise.all([
    loadWord(params),
    getLearningSettings(),
    getPlatformI18n(),
  ]);
  if (!word) notFound();
  const history = await getPracticeHistory(await createClient(), word.card.wordId);

  const w = t.wordPage;
  const m = t.myWords;
  const { card } = word;
  const steps = withPractice(word.steps, history);
  const language = settings.translationLanguage;
  const definition = card.definitions[language] ?? card.definition;
  const day = new Intl.DateTimeFormat(dateLocale(locale), { day: "numeric", month: "short", timeZone: "UTC" });
  const moment = new Intl.DateTimeFormat(dateLocale(locale), {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "UTC",
  });

  const next =
    word.dueOn === null
      ? m.waiting
      : word.dueOn <= utcDay()
        ? m.dueToday
        : day.format(new Date(`${word.dueOn}T00:00:00Z`));
  const facts = word.known
    ? [{ label: w.box, value: w.statusKnown, Icon: Layers }]
    : [
        { label: w.nextReview, value: next, Icon: Calendar },
        { label: w.reviews, value: word.reviewCount, Icon: Repeat },
        { label: w.box, value: word.dueOn === null ? m.queue : card.box, Icon: Layers },
      ];
  // The Leitner box colour each kind of step wears.
  const tones = { added: 2, known: 4, remembered: 4, forgot: 1, mastered: 5, practice: 3 };

  return (
    <div className="space-y-6 sm:space-y-8">
      <PageTitle parent={{ href: word.known ? "/learn/known" : "/learn/words", label: word.known ? t.known.title : m.title }}>{card.lemma}</PageTitle>

      <section className="rise border-[3px] border-line bg-raised p-5 shadow-brutal sm:p-7" style={riseStyle(0)}>
        <WordHead
          lemma={card.lemma}
          ipa={card.ipa}
          partOfSpeech={card.partOfSpeech}
          language={language}
          listenLabel={t.triage.listen}
          translateLabel={t.triage.translateTo}
        >
          {!word.known && word.dueOn !== null && (
            <span
              className={`border-2 border-line px-3 py-1 text-sm font-black uppercase shadow-brutal-sm ${leitnerBoxStyles[card.box]}`}
            >
              {fill(m.box, { box: card.box })}
            </span>
          )}
          {card.level && <span className="border-2 border-line px-3 py-1 text-sm font-black">{card.level}</span>}
        </WordHead>

        <div className="mt-4 grid gap-6 xl:grid-cols-[minmax(0,1fr)_23rem] xl:gap-8">
          <div className="min-w-0">
            <WordTranslation
              translation={card.translations[language]}
              language={language}
              autoLabel={t.common.autoTranslation}
            />
            {definition && (
              <p lang={card.definitions[language] ? language : "en"} className="mt-3 font-semibold">
                {definition}
              </p>
            )}
            {card.example && <WordExample example={card.example} lemma={card.lemma} label={t.triage.example} />}
          </div>

          {/* Phones and wide screens: one fact per row. In between: side by side under the word. */}
          <dl className="border-t-2 border-line sm:grid sm:grid-cols-3 sm:gap-4 xl:-mt-10 xl:block xl:self-start xl:border-t-0 xl:border-l-2 xl:pl-8">
            {facts.map(({ label, value, Icon }) => (
              <div
                key={label}
                className="relative ml-18 flex min-h-18 flex-col-reverse justify-center border-line py-3 not-last:border-b-2 sm:border-b-0! xl:not-last:border-b-2!"
              >
                <dt className="text-sm font-semibold text-muted">{label}</dt>
                <dd className="text-xl leading-tight font-black break-words">
                  <span
                    aria-hidden="true"
                    className="absolute top-1/2 -left-18 flex h-12 w-12 -translate-y-1/2 items-center justify-center border-[3px] border-line bg-surface shadow-brutal-sm"
                  >
                    <Icon className="h-6 w-6" />
                  </span>
                  {value}
                </dd>
              </div>
            ))}
          </dl>
        </div>
      </section>

      <div className="grid gap-6 sm:gap-8 xl:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
        <div className="rise min-w-0" style={riseStyle(1)}>
          <SentenceCheck
            wordId={card.wordId}
            lemma={card.lemma}
            history={history}
            locale={locale}
            dateTag={dateLocale(locale)}
            t={t.sentenceCheck}
            common={t.common}
          />
        </div>

        <section aria-labelledby="timeline-title" className="rise @container min-w-0 border-[3px] border-line bg-raised p-5 shadow-brutal sm:p-7" style={riseStyle(2)}>
          <h2 id="timeline-title" className="text-xl font-black uppercase sm:text-2xl">
            {w.timeline}
          </h2>
          {/* Newest first; the line on the left ties the steps together. */}
          <ol className="mt-4 ml-2 space-y-2 border-l-[3px] border-line py-1">
            {[...steps].reverse().map((step, i) => {
              const tone = leitnerBoxStyles[tones[step.kind]];
              return (
                <li key={i} className="relative pl-6">
                  <span
                    aria-hidden="true"
                    className={`absolute top-1/2 -left-[9.5px] h-4 w-4 -translate-y-1/2 border-[2px] border-line ${tone}`}
                  />
                  <div className="flex min-h-14 overflow-hidden rounded-brutal border-2 border-line bg-surface">
                    <span aria-hidden="true" className={`w-2 shrink-0 border-r-2 border-line ${tone}`} />
                    <div className="flex min-w-0 flex-1 flex-col justify-center gap-x-4 gap-y-1 px-3 py-2 @md:flex-row @md:items-center @md:justify-between">
                      <div className="min-w-0">
                        <p className="flex flex-wrap items-center gap-x-3 gap-y-1 font-black">
                          {w[step.kind]}
                          {step.xp > 0 && (
                            <span className={`font-display border-2 border-line px-2 text-xs leading-5 ${tone}`}>
                              +{step.xp} XP
                            </span>
                          )}
                        </p>
                        {step.practice && (
                      <>
                        <p lang="en" className="mt-1 font-semibold break-words">
                          {step.practice.sentence}
                        </p>
                        <p className="text-sm font-semibold">
                          {step.practice.tense && (
                            <span lang="en">
                              {step.practice.tenseOk ? "✓" : "✗"} {TENSE_INFO[step.practice.tense].name} ·{" "}
                            </span>
                          )}
                          {step.practice.issues.length === 0
                            ? t.sentenceCheck.clean
                            : plural(locale, step.practice.issues.length, t.sentenceCheck.mistakes)}
                        </p>
                      </>
                    )}
                    {step.from !== undefined && step.to !== undefined && (
                      <p className="text-sm font-semibold">{fill(w.boxMove, { from: step.from, to: step.to })}</p>
                    )}
                      </div>
                      <time
                        dateTime={step.at}
                        className="flex shrink-0 items-center gap-2 text-sm font-semibold text-muted @md:border-l-2 @md:border-muted/40 @md:pl-4"
                      >
                        <Calendar className="h-4 w-4 shrink-0" aria-hidden="true" />
                        <span className="@md:min-w-32">{moment.format(new Date(step.at))}</span>
                      </time>
                    </div>
                  </div>
                </li>
              );
            })}
          </ol>
        </section>
      </div>
    </div>
  );
}
