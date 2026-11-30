import { describe, expect, it } from "vitest";

import { closestGoals } from "@/features/rewards/goals";

import { achievements, type AchievementInput } from "./achievements";
import { recordedResult } from "./ledger-overlay";
import { isRecorded, unlockCatalogId } from "./timeline";

const zero: AchievementInput = {
  days: [], levels: [], perBox: {}, hardWords: [], longestStreak: 0, reviews: 0, accuracy: null, mastered: 0, words: 0, known: 0, xp: 0, level: 1,
  perfectDays: 0, bestDay: 0, activeDays: 0, sentences: 0, cleanSentences: 0, tensesUsed: 0, wordTenses: 0, nightReviews: 0, earlyReviews: 0,
  longestCleanRun: 0, phoenixWords: 0, topicMastered: {},
};
// The owner's DEV case: a 14-day streak (streak levels 1–3, gated: frozen_days), night reviews (nightOwl, gated:
// time_zone), 5 sentences (firstSentence, gated: practice_sentences), and lots of reviews.
const local = () => achievements({ ...zero, longestStreak: 14, nightReviews: 60, sentences: 5, reviews: 150, words: 120 });
const GATED = new Set(["track:streak:1", "track:streak:2", "track:streak:3", "badge:nightOwl", "badge:firstSentence"]);

describe("the permanent record decides what is unlocked (web)", () => {
  it("nothing the engine finds is unlocked without a ledger row", () => {
    const out = recordedResult(local(), new Set(), GATED);
    expect(out.unlocked).toBe(0);
    expect(Object.values(out.badges).some(Boolean)).toBe(false);
  });

  it("recorded ids unlock; gated ones are held as 'gated', the rest as 'saving'", () => {
    const out = recordedResult(local(), new Set(["badge:firstStep", "track:reviews:1", "track:reviews:2", "track:words:1", "track:words:2", "track:words:3"]), GATED);
    expect(out.badges.firstStep).toBe(true);
    expect(out.badgeHolds.nightOwl).toBe("gated");
    expect(out.badgeHolds.firstSentence).toBe("gated");
    const streak = out.tracks.find((t) => t.id === "streak")!;
    expect([streak.tier, streak.hold]).toEqual([0, "gated"]);
    expect(out.tracks.find((t) => t.id === "words")!.tier).toBe(3);
    expect(out.unlocked).toBe(1 + 2 + 3);
  });

  it("dashboard goals skip held levels", () => {
    const out = recordedResult(local(), new Set(), GATED);
    const goals = closestGoals(out.tracks.filter((t) => t.hold === null));
    expect(goals.map((g) => g.id)).not.toContain("streak");
  });
});

describe("the timeline shows only recorded unlocks", () => {
  it("maps a replayed unlock to its catalog id (levels are 1-based)", () => {
    expect(unlockCatalogId({ kind: "badge", id: "firstStep" })).toBe("badge:firstStep");
    expect(unlockCatalogId({ kind: "track", id: "streak", target: 3 })).toBe("track:streak:1");
    expect(unlockCatalogId({ kind: "track", id: "streak", target: 14 })).toBe("track:streak:3");
    expect(unlockCatalogId({ kind: "track", id: "reviews", target: 100 })).toBe("track:reviews:2");
  });

  it("keeps recorded unlocks and drops the rest (a gated streak level never shows as unlocked)", () => {
    const recorded = isRecorded(new Set(["badge:firstStep", "track:reviews:1"]));
    expect(recorded({ kind: "badge", id: "firstStep" })).toBe(true);
    expect(recorded({ kind: "track", id: "reviews", target: 10 })).toBe(true);
    expect(recorded({ kind: "track", id: "streak", target: 3 })).toBe(false);
    expect(recorded({ kind: "badge", id: "nightOwl" })).toBe(false);
  });
});
