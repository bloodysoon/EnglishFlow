import { describe, expect, it } from "vitest";

import { dayUpTo } from "@/features/achievements/timeline";
import { boxMoves, dayFilters, recallChange } from "./day-groups";
import type { DayStep } from "./queries";

const step = (kind: DayStep["kind"], from?: number, to?: number): DayStep => ({
  kind, from, to, at: "2026-11-01T10:00:00Z", xp: 0, wordId: "w", lemma: "w", level: null, translation: null, box: null, known: false,
});
const day = (date: string, remembered: number, forgot: number) => ({ ...dayUpTo(date, []), remembered, forgot });

describe("dayFilters", () => {
  it("lists only what the day has", () => {
    expect(dayFilters(day("2026-11-01", 0, 0), 0, 0)).toEqual([]);
    expect(dayFilters(day("2026-11-01", 0, 1), 1, 0)).toEqual(["reviews", "achievements"]);
    expect(dayFilters({ ...day("2026-11-01", 0, 0), added: 1 }, 0, 2)).toEqual(["words", "social"]);
  });
});

describe("boxMoves", () => {
  it("counts each from-to pair and skips steps without boxes", () => {
    expect(boxMoves([step("remembered", 2, 3), step("added"), step("forgot", 1, 1), step("remembered", 2, 3)])).toEqual([
      { from: 1, to: 1, count: 1 },
      { from: 2, to: 3, count: 2 },
    ]);
  });
});

describe("recallChange", () => {
  const today = day("2026-11-10", 9, 1);
  it("compares with the 7 days before, not with older or later days", () => {
    expect(recallChange([day("2026-11-02", 0, 50), day("2026-11-03", 5, 5), today, day("2026-11-11", 0, 50)], today)).toBe(40);
  });
  it("is null without enough reviews on either side", () => {
    expect(recallChange([day("2026-11-09", 4, 0), today], today)).toBeNull();
    expect(recallChange([day("2026-11-09", 9, 1)], day("2026-11-10", 4, 0))).toBeNull();
  });
});
