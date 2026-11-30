import { describe, expect, it } from "vitest";

import { achievements, type AchievementInput } from "./achievements";
import { CATALOG } from "./catalog";
import { buildCollection } from "./collection";

const zero: AchievementInput = {
  days: [], levels: [], perBox: {}, hardWords: [], longestStreak: 0, reviews: 0, accuracy: null, mastered: 0, words: 0, known: 0, xp: 0, level: 1,
  perfectDays: 0, bestDay: 0, activeDays: 0, sentences: 0, cleanSentences: 0, tensesUsed: 0, wordTenses: 0, nightReviews: 0, earlyReviews: 0,
  longestCleanRun: 0, phoenixWords: 0, topicMastered: {},
};
const ledger = (...ids: string[]) => new Map(ids.map((id, i) => [id, `2026-11-${String(10 + i).padStart(2, "0")}T10:00:00Z`]));
// The owner's DEV record (17 rows), including badge:friendInviter, one of the 99 newer units.
const OWNER = [
  "badge:firstStep", "badge:friendInviter", "badge:weekendWarrior", "track:activeDays:1", "track:bestDay:1", "track:known:1", "track:known:2",
  "track:known:3", "track:level:1", "track:level:2", "track:reviews:1", "track:reviews:2", "track:words:1", "track:words:2", "track:words:3",
  "track:xp:1", "track:xp:2",
];

describe("one catalog: all 200 achievements", () => {
  it("has the canonical 200 units, unique ids, 11 secrets, 8 categories", () => {
    expect(CATALOG.units).toHaveLength(200);
    expect(new Set(CATALOG.units.map((u) => u.id)).size).toBe(200);
    expect(CATALOG.units.filter((u) => u.secret)).toHaveLength(11);
    expect(new Set(CATALOG.units.map((u) => u.category))).toEqual(new Set(["learning", "streaks", "practice", "special", "topics", "duels", "friends", "completionist"]));
    expect(CATALOG.units.filter((u) => u.original)).toHaveLength(101);
  });
});

describe("the permanent record decides what is unlocked", () => {
  it("the owner's 17 recorded ids give 17 / 200 (the old page dropped badge:friendInviter: 16 / 101)", () => {
    const c = buildCollection(CATALOG, ledger(...OWNER), achievements({ ...zero, reviews: 150, words: 120 }));
    expect([c.counts.unlocked, c.counts.total]).toEqual([17, 200]);
    expect(c.units.find((s) => s.unit.id === "badge:friendInviter")!.status).toBe("unlocked");
  });

  it("no record → nothing unlocked, however much the engine finds; an unreadable record is flagged", () => {
    const local = achievements({ ...zero, reviews: 1000, words: 1000, longestStreak: 30 });
    const empty = buildCollection(CATALOG, new Map(), local);
    expect(empty.counts.unlocked).toBe(0);
    expect(empty.ledger).toBe("read");
    const unreadable = buildCollection(CATALOG, null, local);
    expect([unreadable.ledger, unreadable.counts.unlocked]).toEqual(["unavailable", 0]);
  });

  it("ids outside the catalog are ignored, so the count is ledger ∩ catalog", () => {
    expect(buildCollection(CATALOG, ledger("badge:firstStep", "badge:notInTheCatalog"), null).counts.unlocked).toBe(1);
  });

  it("reached but not recorded: locked, with a hold note (gated or saving), never unlocked", () => {
    const c = buildCollection(CATALOG, new Map(), achievements({ ...zero, longestStreak: 14, reviews: 150 }));
    const streak1 = c.units.find((s) => s.unit.id === "track:streak:1")!;
    expect([streak1.status, streak1.hold]).toEqual(["locked", "gated"]);
    const reviews1 = c.units.find((s) => s.unit.id === "track:reviews:1")!;
    expect([reviews1.status, reviews1.hold]).toEqual(["locked", "saving"]);
    const reviews3 = c.units.find((s) => s.unit.id === "track:reviews:3")!;
    expect([reviews3.status, reviews3.hold, reviews3.progress]).toEqual(["locked", null, { value: 150, target: 500 }]);
  });
});

describe("secrets and categories", () => {
  it("a secret is masked and counted under Special until it is recorded, even when reached", () => {
    const c = buildCollection(CATALOG, new Map(), achievements({ ...zero, nightReviews: 60 }));
    const owl = c.units.find((s) => s.unit.id === "badge:nightOwl")!;
    expect([owl.status, owl.category, owl.progress, owl.hold]).toEqual(["secret", "special", null, null]);
    const recorded = buildCollection(CATALOG, ledger("badge:nightOwl"), null).units.find((s) => s.unit.id === "badge:nightOwl")!;
    expect([recorded.status, recorded.category]).toEqual(["unlocked", "special"]);
  });

  it("category totals add up to 200 and match the catalog's visible categories", () => {
    const c = buildCollection(CATALOG, ledger(...OWNER), null);
    expect(Object.values(c.byCategory).reduce((n, t) => n + t.total, 0)).toBe(200);
    expect(Object.values(c.byCategory).reduce((n, t) => n + t.unlocked, 0)).toBe(17);
    expect(c.byCategory.friends.unlocked).toBe(1);
  });

  it("up next: locked units with measured progress, closest first; recent: newest unlocks first", () => {
    const c = buildCollection(CATALOG, ledger("track:words:1", "badge:firstStep"), achievements({ ...zero, words: 45, reviews: 9 }));
    expect(c.upNext.map((s) => s.unit.id)).toEqual(["track:reviews:1", "track:words:2", "track:words:3"]);
    expect(c.recent.map((s) => s.unit.id)).toEqual(["badge:firstStep", "track:words:1"]);
  });

  it("up next never suggests a unit behind a closed trust check (learning more can't unlock it yet)", () => {
    const c = buildCollection(CATALOG, new Map(), achievements({ ...zero, longestStreak: 2, reviews: 9 }));
    expect(c.upNext.map((s) => s.unit.id)).not.toContain("track:streak:1");
    expect(c.upNext[0].unit.id).toBe("track:reviews:1");
  });
});
