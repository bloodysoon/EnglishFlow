import { describe, expect, it } from "vitest";

import type { PracticeRow } from "@/features/writing/history";
import { TENSES } from "@/features/writing/tenses";
import { achievements } from "./achievements";
import { CATALOG } from "./catalog";
import { buildCollection } from "./collection";
import { replayedUnlockDates } from "./unlock-dates";

const row = (day: number, tense: string | null, rest: Partial<PracticeRow> = {}): PracticeRow => ({
  created_at: `2026-11-${String(day).padStart(2, "0")}T10:00:00Z`,
  word_id: "w",
  tense,
  tense_ok: tense ? true : null,
  issues: [],
  ...rest,
});

describe("replayedUnlockDates", () => {
  it("dates Time traveller at the sentence with the second correct tense", () => {
    const dates = replayedUnlockDates(
      [
        row(1, "present-perfect"),
        row(2, "present-perfect"),
        row(3, "present-simple", { issues: [{}] }), // a mistake: does not count
        row(4, "past-simple", { tense_ok: false }), // wrong tense: does not count
        row(5, "present-continuous"),
        row(6, "present-perfect"),
      ],
      [],
    );
    expect(dates.get("track:tensesUsed:1")).toBe("2026-11-05T10:00:00Z");
    expect(dates.has("track:tensesUsed:2")).toBe(false);
  });

  it("dates every tense on one word, and the streak's day even after it is broken", () => {
    const tenses = replayedUnlockDates(TENSES.map((t, i) => row(i + 1, t)), []);
    expect(tenses.get("badge:tenseMaster")).toBe(`2026-11-${TENSES.length}T10:00:00Z`);
    const streak = replayedUnlockDates([], ["2026-11-03", "2026-11-01", "2026-11-02", "2026-11-20"]);
    expect(streak.get("track:streak:1")).toBe("2026-11-03T00:00:00Z");
  });

  it("every id it dates is in the catalog, and the newest shows in Recently unlocked; a recorded date wins", () => {
    const dates = replayedUnlockDates([row(1, "past-simple"), row(5, "present-simple")], ["2026-11-01", "2026-11-02", "2026-11-03"]);
    const ids = new Set(CATALOG.units.map((u) => u.id));
    expect([...dates.keys()].filter((id) => !ids.has(id))).toEqual([]);
    const c = buildCollection(CATALOG, new Map([...dates, ["track:streak:1", "2026-11-09T00:00:00Z"]]), null);
    expect(c.recent.slice(0, 2).map((s) => s.unit.id)).toEqual(["track:streak:1", "track:tensesUsed:1"]);
  });

  it("never dates what the engine has not reached", () => {
    const none = { days: [], levels: [], perBox: {}, hardWords: [], longestStreak: 0, reviews: 0, accuracy: null, mastered: 0, words: 0, known: 0, xp: 0, level: 1, perfectDays: 0, bestDay: 0, activeDays: 0, sentences: 2, cleanSentences: 2, tensesUsed: 2, wordTenses: 2, nightReviews: 0, earlyReviews: 0, longestCleanRun: 0, phoenixWords: 0, topicMastered: {} };
    const reached = buildCollection(CATALOG, new Map(), achievements(none)).units.filter((s) => s.status === "unlocked").map((s) => s.unit.id);
    const dated = [...replayedUnlockDates([row(1, "past-simple"), row(5, "present-simple")], []).keys()];
    expect(dated.filter((id) => !reached.includes(id))).toEqual([]);
  });
});
