import { ChartTip, tipAlign, tipMark } from "@/components/statistics/chart-tip";
import type { Locale } from "@/features/i18n/locales";
import { dateLocale } from "@/features/i18n/platform";
import { plural, type Plural } from "@/features/i18n/plural";
import { intensity, type HeatCell } from "@/features/learning/statistics";

// Heatmap steps: one hue, light → dark (0 = nothing that day).
const heatTone = ["bg-canvas", "bg-primary/25", "bg-primary/50", "bg-primary/75", "bg-primary"] as const;

const formatDay = (locale: Locale, day: string, options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat(dateLocale(locale), { ...options, timeZone: "UTC" }).format(new Date(`${day}T00:00:00Z`));

// Reviews per day as weeks of cells (heatmapWeeks). The weeks share the card's
// width, so the map fills it on wide screens; below min-w it scrolls instead,
// starting at today. Months along the top, Mon/Wed/Fri on the left.
export function ActivityHeatmap({
  weeks,
  locale,
  reviewsCount,
  less,
  more,
}: {
  weeks: HeatCell[][];
  locale: Locale;
  reviewsCount: Plural;
  less: string;
  more: string;
}) {
  const max = Math.max(0, ...weeks.flat().map((cell) => cell?.reviews ?? 0));
  const monthOf = (week: HeatCell[]) => week[0]?.day.slice(0, 7);
  const fullDate = (day: string) => formatDay(locale, day, { day: "numeric", month: "short", year: "numeric" });
  const today = weeks.flat().findLast((cell) => cell)?.day;
  const columns = { gridTemplateColumns: `repeat(${weeks.length}, minmax(0, 1fr))` };
  // 2026-11-16 is a Monday.
  const weekday = (i: number) => formatDay(locale, `2026-11-${16 + i}`, { weekday: "short" });

  return (
    <>
      {/* rtl: on narrow screens the scroller starts at today, on the right. */}
      <div dir="rtl" className="mt-5 overflow-x-auto pb-2">
        <div dir="ltr" className="flex min-w-[46rem] gap-2" aria-hidden="true">
          <div className="flex shrink-0 flex-col gap-[3px] pt-6 text-[10px] font-bold text-muted">
            {Array.from({ length: 7 }, (_, d) => (
              <span key={d} className="flex flex-1 items-center leading-none">
                {d % 2 === 0 ? weekday(d) : ""}
              </span>
            ))}
          </div>
          <div className="min-w-0 flex-1">
            <div className="grid h-6 gap-[3px]" style={columns}>
              {weeks.map((week, w) => (
                <span key={w} className="overflow-visible text-[11px] font-bold whitespace-nowrap text-muted">
                  {w > 0 && monthOf(week) !== monthOf(weeks[w - 1]) && week[0] ? formatDay(locale, week[0].day, { month: "short" }) : ""}
                </span>
              ))}
            </div>
            <div className="grid gap-[3px]" style={columns}>
              {weeks.map((week, w) => (
                <div key={w} className="flex flex-col gap-[3px]">
                  {week.map((cell, d) =>
                    cell ? (
                      <span
                        key={d}
                        tabIndex={-1}
                        className={`aspect-square w-full rounded-[3px] border border-line/30 ${heatTone[intensity(cell.reviews, max)]} ${
                          cell.day === today ? "outline-2 outline-offset-1 outline-primary outline-solid" : ""
                        } ${tipMark}`}
                      >
                        <ChartTip text={`${fullDate(cell.day)} · ${plural(locale, cell.reviews, reviewsCount)}`} align={tipAlign(w, weeks.length)} />
                      </span>
                    ) : (
                      <span key={d} className="aspect-square w-full" />
                    ),
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
      <div className="mt-3 flex items-center justify-end gap-1 text-xs font-bold text-muted" aria-hidden="true">
        {less}
        {heatTone.map((tone) => (
          <span key={tone} className={`h-3 w-3 rounded-[3px] border border-line/30 ${tone}`} />
        ))}
        {more}
      </div>
    </>
  );
}
