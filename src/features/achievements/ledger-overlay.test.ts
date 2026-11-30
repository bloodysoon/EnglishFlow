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
// The owner's DEV case: a 14-day streak (streak levels 1–2, gated: frozen_days), night reviews (nightOwl, gated:
// time_zone), 5 sentences (sentences level 1, gated: practice_sentences), and lots of reviews.
const local = () => achievements({ ...zero, longestStreak: 14, nightReviews: 60, sentences: 5, reviews: 150, words: 120 });
const GATED = new Set(["track:streak:1", "track:streak:2", "track:streak:3", "badge:nightOwl", "track:sentences:1"]);

describe("unlocked = reached on the device or recorded (web, as on main)", () => {
  it("everything the engine reaches is unlocked without a ledger row, trust-gated included; no holds", () => {
    const l = local();
    const out = recordedResult(l, new Set(), GATED);
    expect(out.unlocked).toBe(l.unlocked);
    expect([out.badges.nightOwl, out.badgeHolds.nightOwl]).toEqual([true, null]);
    expect(out.tracks.find((t) => t.id === "streak")!.tier).toBe(2);
    expect(out.tracks.every((t) => t.hold === null)).toBe(true);
  });

  it("a recorded level beyond the device's reach still counts (e.g. reached on another device)", () => {
    const l = local();
    const out = recordedResult(l, new Set(["track:words:4", "badge:comeback"]), GATED);
    expect(out.tracks.find((t) => t.id === "words")!.tier).toBe(4); // 120 words reach 3; level 4 is recorded
    expect(out.badges.comeback).toBe(true);
    expect(out.unlocked).toBe(l.unlocked + 2);
  });

  it("dashboard goals point at the next level not yet reached", () => {
    const out = recordedResult(local(), new Set(), GATED);
    expect(closestGoals(out.tracks).every((g) => g.next !== null && g.value < g.next)).toBe(true);
  });
});

describe("the timeline shows only recorded unlocks", () => {
  it("maps a replayed unlock to its catalog id (levels are 1-based)", () => {
    expect(unlockCatalogId({ kind: "badge", id: "firstStep" })).toBe("badge:firstStep");
    expect(unlockCatalogId({ kind: "track", id: "streak", target: 3 })).toBe("track:streak:1");
    expect(unlockCatalogId({ kind: "track", id: "streak", target: 30 })).toBe("track:streak:3");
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
