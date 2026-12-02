import type { Metadata } from "next";
import Link from "next/link";

import { MyWordsList } from "@/components/learn/my-words-list";
import { buttonClasses } from "@/components/ui/button";
import { PageTitle } from "@/components/ui/page-title";
import { MY_WORDS_LIMIT, getMyWords } from "@/features/learning/word-lists";
import { utcDay } from "@/features/learning/stats";
import { fill } from "@/features/i18n/locales";
import { dateLocale, getPlatformI18n } from "@/features/i18n/platform";
import { plural } from "@/features/i18n/plural";
import { getLearningSettings } from "@/features/settings/profile";
import { createClient } from "@/lib/supabase/server";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getPlatformI18n();
  return { title: t.meta.myWords };
}

export default async function MyWordsPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null; // the platform layout already redirects

  const [{ settings }, { locale, t }] = await Promise.all([getLearningSettings(), getPlatformI18n()]);
  const m = t.myWords;
  const words = await getMyWords(supabase, user.id, settings.translationLanguage);

  return (
    <div className="space-y-8">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="lg:flex lg:flex-wrap lg:items-baseline lg:gap-x-5 lg:space-y-0">
          <PageTitle parent={{ href: "/learn/new-words", label: t.common.learn }}>{m.title}</PageTitle>
          <p className="mt-2 font-semibold text-muted lg:mt-0">
            {plural(locale, words.length, t.common.words)}
            {words.length >= MY_WORDS_LIMIT && ` ${fill(m.showingLatest, { n: MY_WORDS_LIMIT })}`}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href="/learn/known" className={buttonClasses({ variant: "secondary" })}>
            {t.learn.known}
          </Link>
          <Link href="/learn/add" className={buttonClasses({ className: "bg-box-4! text-on-box!" })}>
            {m.addWord}
          </Link>
        </div>
      </header>

      {words.length === 0 ? (
        <p className="max-w-xl border-[3px] border-line bg-surface p-5 font-semibold shadow-brutal-md">{m.empty}</p>
      ) : (
        <MyWordsList
          words={words}
          language={settings.translationLanguage}
          locale={locale}
          dateTag={dateLocale(locale)}
          today={utcDay()}
          t={m}
          nextReview={t.wordPage.nextReview}
          wordsLabel={t.common.words}
          posNames={t.addWord.partsOfSpeech}
        />
      )}
    </div>
  );
}
