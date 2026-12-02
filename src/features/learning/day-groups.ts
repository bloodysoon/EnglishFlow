import type { TimelineDay } from "@/features/achievements/timeline";
import { accuracyOf, reviewsOf, type DayActivity } from "./statistics";
import type { DayStep } from "./queries";
import { addDays } from "./stats";

export const FILTERS = ["all", "reviews", "words", "achievements", "social"] as const;
export type Filter = (typeof FILTERS)[number];

// Which filters a timeline day shows up under, besides "all".
export function dayFilters(day: TimelineDay, unlocks: number, social: number): Filter[] {
  const is: [Filter, boolean][] = [
    ["reviews", reviewsOf(day) > 0 || Object.keys(day.boxes).length > 0],
    ["words", day.added > 0 || day.practice.count > 0],
    ["achievements", unlocks > 0],
    ["social", social > 0],
  ];
  return is.flatMap(([filter, yes]) => (yes ? [filter] : []));
}

// Box moves of the reviews, with how many there were of each.
export function boxMoves(steps: DayStep[]): { from: number; to: number; count: number }[] {
  const moves = new Map<string, { from: number; to: number; count: number }>();
  for (const { from, to } of steps) {
    if (from === undefined || to === undefined) continue;
    const move = moves.get(`${from}-${to}`) ?? { from, to, count: 0 };
    move.count++;
    moves.set(`${from}-${to}`, move);
  }
  return [...moves.values()].sort((a, b) => a.from - b.from || a.to - b.to);
}

// Fewer reviews than this say nothing about recall.
export const RECALL_MIN = 5;

// The day's recall against the 7 days before it, in percentage points; null when either side is too small.
export function recallChange(days: DayActivity[], day: DayActivity): number | null {
  const from = addDays(day.day, -7);
  const before = days
    .filter((d) => d.day >= from && d.day < day.day)
    .reduce((sum, d) => ({ remembered: sum.remembered + d.remembered, forgot: sum.forgot + d.forgot }), { remembered: 0, forgot: 0 });
  if (reviewsOf(day) < RECALL_MIN || reviewsOf(before) < RECALL_MIN) return null;
  return Math.round((accuracyOf(day)! - accuracyOf(before)!) * 100);
}
