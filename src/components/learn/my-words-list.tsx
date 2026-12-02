"use client";

import { useState, type ReactNode } from "react";
import Link from "next/link";
import { ChevronDown, Search } from "lucide-react";

import { leitnerBoxStyles } from "@/components/landing/leitner-box-styles";
import { RemoveWordButton } from "@/components/learn/remove-word-button";
import { Input } from "@/components/ui/input";
import { CEFR_LEVELS } from "@/features/dictionary/cefr";
import { fill, type Locale } from "@/features/i18n/locales";
import type { PlatformDictionary } from "@/features/i18n/platform";
import { plural } from "@/features/i18n/plural";
import { WORD_SORTS, boxKey, filterWords, type WordFilters } from "@/features/learning/word-filter";
import type { MyWord } from "@/features/learning/word-lists";

function FilterSelect({
  label,
  value,
  onChange,
  className = "",
  children,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div className={`relative min-w-0 ${className}`}>
      <select
        aria-label={label}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="min-h-11 w-full cursor-pointer appearance-none truncate border-2 border-line bg-surface py-2 pr-9 pl-3 text-sm font-semibold text-fg"
      >
        {children}
      </select>
      <ChevronDown
        className="pointer-events-none absolute top-1/2 right-3 h-4 w-4 -translate-y-1/2"
        strokeWidth={2.5}
        aria-hidden="true"
      />
    </div>
  );
}

const chip = "border-2 border-muted/60 px-2 py-0.5 text-xs font-bold";

type Props = {
  words: MyWord[];
  language: "ru" | "ro" | "id";
  locale: Locale;
  // BCP 47 tag for dates, e.g. "ru-RU".
  dateTag: string;
  today: string;
  t: PlatformDictionary["myWords"];
  nextReview: string;
  wordsLabel: PlatformDictionary["common"]["words"];
  posNames: Record<string, string>;
};

// My words with search, sorting and filters; everything happens in the browser.
export function MyWordsList({ words, language, locale, dateTag, today, t, nextReview, wordsLabel, posNames }: Props) {
  const [filters, setFilters] = useState<WordFilters>({ search: "", sort: "due", box: "", level: "", pos: "" });
  const set = (change: Partial<WordFilters>) => setFilters((current) => ({ ...current, ...change }));

  const shown = filterWords(words, filters);
  // Offer only what the list holds, plus a current choice whose last word was just removed.
  const boxes = ["queue", "1", "2", "3", "4", "5"].filter((b) => b === filters.box || words.some((w) => boxKey(w) === b));
  const levels = CEFR_LEVELS.filter((l) => l === filters.level || words.some((w) => w.level === l));
  const parts = [...new Set([...words.map((w) => w.partOfSpeech), filters.pos])].filter(Boolean).sort();

  const boxName = (box: string) => (box === "queue" ? t.queue : fill(t.box, { box }));
  const posName = (pos: string) => posNames[pos] ?? pos;
  const day = new Intl.DateTimeFormat(dateTag, { day: "numeric", month: "short", timeZone: "UTC" });
  const status = (dueOn: string | null) =>
    dueOn === null ? t.waiting : dueOn <= today ? t.dueToday : day.format(new Date(`${dueOn}T00:00:00Z`));

  return (
    <section className="border-[3px] border-line bg-raised shadow-brutal">
      <div className="grid grid-cols-2 items-center gap-3 md:grid-cols-4 border-b-[3px] border-line p-3 sm:p-4 2xl:flex">
        <div className="relative col-span-full 2xl:flex-1 2xl:border-r-2 2xl:border-muted/40 2xl:pr-4">
          <Search className="pointer-events-none absolute top-1/2 left-3 h-5 w-5 -translate-y-1/2" aria-hidden="true" />
          <Input
            type="search"
            aria-label={t.search}
            placeholder={t.search}
            value={filters.search}
            onChange={(event) => set({ search: event.target.value })}
            className="pl-11!"
          />
        </div>
        <FilterSelect
          label={t.sort}
          value={filters.sort}
          onChange={(value) => set({ sort: WORD_SORTS.find((s) => s === value) ?? "due" })}
        >
          {WORD_SORTS.map((sort) => (
            <option key={sort} value={sort}>
              {t.sort}: {t.sorts[sort]}
            </option>
          ))}
        </FilterSelect>
        <FilterSelect label={t.allBoxes} value={filters.box} onChange={(box) => set({ box })}>
          <option value="">{t.allBoxes}</option>
          {boxes.map((box) => (
            <option key={box} value={box}>
              {boxName(box)}
            </option>
          ))}
        </FilterSelect>
        <FilterSelect label={t.allLevels} value={filters.level} onChange={(level) => set({ level })}>
          <option value="">{t.allLevels}</option>
          {levels.map((level) => (
            <option key={level}>{level}</option>
          ))}
        </FilterSelect>
        <FilterSelect label={t.allParts} value={filters.pos} onChange={(pos) => set({ pos })}>
          <option value="">{t.allParts}</option>
          {parts.map((pos) => (
            <option key={pos} value={pos}>
              {posName(pos)}
            </option>
          ))}
        </FilterSelect>
        <p role="status" className="col-span-full text-sm font-semibold whitespace-nowrap text-muted 2xl:ml-auto">
          {plural(locale, shown.length, wordsLabel)}
        </p>
      </div>

      {shown.length === 0 ? (
        <p className="p-5 font-semibold text-muted">{t.noMatch}</p>
      ) : (
        <ul className="divide-y-2 divide-line">
          {shown.map((word) => (
            <li key={word.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3 sm:px-6">
              <span
                className={`min-w-20 border-2 border-line px-2 py-1 text-center text-sm font-black xl:w-28 ${leitnerBoxStyles[word.box]}`}
              >
                {boxName(boxKey(word))}
              </span>
              {/* min-w-36: on phones the rest wraps below instead of crushing the word. */}
              <div className="min-w-36 flex-1">
                <p className="text-lg leading-snug font-black break-words">
                  <Link
                    href={`/learn/words/${word.id}`}
                    lang="en"
                    className="decoration-2 underline-offset-4 hover:underline hover:decoration-mark"
                  >
                    {word.lemma}
                  </Link>
                  {word.custom && (
                    <span className="ml-2 border-[2px] border-line bg-box-4 px-1.5 text-xs font-black text-on-box uppercase">
                      {t.mine}
                    </span>
                  )}
                </p>
                <p lang={language} className="text-sm font-semibold text-muted">
                  {word.translation ?? t.noTranslation}
                </p>
              </div>
              <div className="flex flex-wrap gap-2 xl:flex-1">
                {word.partOfSpeech && <span className={chip}>{posName(word.partOfSpeech)}</span>}
                {word.level && <span className={chip}>{word.level}</span>}
              </div>
              <div className="sm:min-w-32">
                {word.dueOn !== null && <p className="text-xs font-semibold text-muted">{nextReview}</p>}
                <p className="text-sm font-black uppercase">{status(word.dueOn)}</p>
              </div>
              <div className="ml-auto flex justify-end sm:min-w-24 border-muted/40 sm:border-l-2 sm:pl-4">
                <RemoveWordButton wordId={word.id} lemma={word.lemma} custom={word.custom} t={t} />
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
