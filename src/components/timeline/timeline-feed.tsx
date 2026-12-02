"use client";

import { useState } from "react";

import type { PlatformDictionary } from "@/features/i18n/platform";
import type { Locale } from "@/features/i18n/locales";
import { FILTERS, type Filter } from "@/features/learning/day-groups";
import { TimelineDayCard, type FeedDay } from "./timeline-day-card";

export type TimelineLabels = Pick<PlatformDictionary, "history" | "wordPage" | "sentenceCheck" | "common" | "myWords">;

// The days, newest first, with the filter above them. The newest day starts open.
export function TimelineFeed({
  days,
  locale,
  timeLocale,
  t,
}: {
  days: FeedDay[];
  locale: Locale;
  timeLocale: string;
  t: TimelineLabels;
}) {
  const [filter, setFilter] = useState<Filter>("all");
  const h = t.history;
  const matches = (day: FeedDay) => filter === "all" || day.filters.includes(filter);

  return (
    <div className="space-y-6">
      <div role="group" aria-label={h.filter} className="flex flex-wrap gap-2">
        {FILTERS.map((f) => (
          <button
            key={f}
            type="button"
            aria-pressed={filter === f}
            onClick={() => setFilter(f)}
            className={`min-h-11 cursor-pointer border-[3px] border-line px-3 text-sm font-black ${
              filter === f ? "bg-primary text-on-primary" : "bg-raised shadow-brutal-sm hover:bg-canvas"
            }`}
          >
            {h.filters[f]}
          </button>
        ))}
      </div>

      <p role="status" className="font-semibold text-muted empty:hidden">
        {days.some(matches) ? "" : h.filterEmpty}
      </p>

      {/* Hidden, not removed, so opened days stay open when the filter changes. */}
      <ol className="ml-2.5 border-l-[3px] border-line">
        {days.map((day, i) => (
          <li key={day.day.day} hidden={!matches(day)} className="relative pb-6 pl-5 last:pb-0 sm:pl-8">
            <TimelineDayCard data={day} startOpen={i === 0} filter={filter} locale={locale} timeLocale={timeLocale} t={t} />
          </li>
        ))}
      </ol>
    </div>
  );
}
