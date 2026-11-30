import { describe, expect, it } from "vitest";

import { achievements, type AchievementInput } from "./achievements";
import { CATALOG } from "./catalog";
import { buildCollection, cardIds, cardsOf, groupsOf, isNewCard, isNewUnlock } from "./collection";

const zero: AchievementInput = {
  days: [], levels: [], perBox: {}, hardWords: [], longestStreak: 0, reviews: 0, accuracy: null, mastered: 0, words: 0, known: 0, xp: 0, level: 1,
  perfectDays: 0, bestDay: 0, activeDays: 0, sentences: 0, cleanSentences: 0, tensesUsed: 0, wordTenses: 0, nightReviews: 0, earlyReviews: 0,
  longestCleanRun: 0, phoenixWords: 0, topicMastered: {},
};
const ledger = (...ids: string[]) => new Map(ids.map((id, i) => [id, `2026-11-${String(10 + i).padStart(2, "0")}T10:00:00Z`]));
// The owner's DEV record (17 rows), including badge:friendInviter (a server-decided unit).
const OWNER = [
  "badge:firstStep", "badge:friendInviter", "badge:weekendWarrior", "track:activeDays:1", "track:bestDay:1", "track:known:1", "track:known:2",
  "track:known:3", "track:level:1", "track:level:2", "track:reviews:1", "track:reviews:2", "track:words:1", "track:words:2", "track:words:3",
  "track:xp:1", "track:xp:2",
];

describe("one catalog: all 275 achievements", () => {
  it("has the canonical 275 units, unique ids, 11 secrets, 8 categories", () => {
    expect(CATALOG.units).toHaveLength(275);
    expect(new Set(CATALOG.units.map((u) => u.id)).size).toBe(275);
    expect(CATALOG.version).toBe(2);
    expect(CATALOG.units.filter((u) => u.secret)).toHaveLength(11);
    expect(new Set(CATALOG.units.map((u) => u.category))).toEqual(new Set(["learning", "streaks", "practice", "special", "topics", "duels", "friends", "completionist"]));
    expect(CATALOG.units.filter((u) => u.original)).toHaveLength(154); // measured by this app's engine
  });
});

describe("the permanent record decides what is unlocked", () => {
  it("the owner's 17 recorded ids give 17 / 275", () => {
    const c = buildCollection(CATALOG, ledger(...OWNER), achievements({ ...zero, reviews: 150, words: 120 }));
    expect([c.counts.unlocked, c.counts.total]).toEqual([17, 275]);
    expect(c.units.find((s) => s.unit.id === "badge:friendInviter")!.status).toBe("unlocked");
  });

  it("as on main: whatever the engine reaches is unlocked, with or without a record; an unreadable record is flagged", () => {
    const local = achievements({ ...zero, reviews: 1000, words: 1000, longestStreak: 30 });
    const empty = buildCollection(CATALOG, new Map(), local);
    expect(empty.counts.unlocked).toBe(local.unlocked);
    expect(empty.ledger).toBe("read");
    const unreadable = buildCollection(CATALOG, null, local);
    expect([unreadable.ledger, unreadable.counts.unlocked]).toEqual(["unavailable", local.unlocked]);
    // A recorded unit the engine can't measure (friends) adds to it; dates come from the record only.
    const both = buildCollection(CATALOG, ledger("badge:friendInviter"), local);
    expect(both.counts.unlocked).toBe(local.unlocked + 1);
    expect(both.units.find((s) => s.unit.id === "track:reviews:1")!.unlockedAt).toBeNull();
  });

  it("ids outside the catalog are ignored, so the count is ledger ∩ catalog", () => {
    expect(buildCollection(CATALOG, ledger("badge:firstStep", "badge:notInTheCatalog"), null).counts.unlocked).toBe(1);
  });

  it("reached but not recorded: unlocked now, trust-gated or not (no hold notes)", () => {
    const c = buildCollection(CATALOG, new Map(), achievements({ ...zero, longestStreak: 14, reviews: 150 }));
    const streak1 = c.units.find((s) => s.unit.id === "track:streak:1")!;
    expect([streak1.status, streak1.hold]).toEqual(["unlocked", null]);
    const reviews1 = c.units.find((s) => s.unit.id === "track:reviews:1")!;
    expect([reviews1.status, reviews1.hold]).toEqual(["unlocked", null]);
    const reviews3 = c.units.find((s) => s.unit.id === "track:reviews:3")!;
    expect([reviews3.status, reviews3.hold, reviews3.progress]).toEqual(["locked", null, { value: 150, target: 500 }]);
  });
});

describe("secrets and categories", () => {
  it("a secret is masked until it is reached or recorded", () => {
    const hidden = buildCollection(CATALOG, new Map(), achievements(zero)).units.find((s) => s.unit.id === "badge:nightOwl")!;
    expect([hidden.status, hidden.category]).toEqual(["secret", "special"]);
    const c = buildCollection(CATALOG, new Map(), achievements({ ...zero, nightReviews: 60 }));
    const owl = c.units.find((s) => s.unit.id === "badge:nightOwl")!;
    expect([owl.status, owl.category, owl.progress, owl.hold]).toEqual(["unlocked", "special", null, null]);
    const recorded = buildCollection(CATALOG, ledger("badge:nightOwl"), null).units.find((s) => s.unit.id === "badge:nightOwl")!;
    expect([recorded.status, recorded.category]).toEqual(["unlocked", "special"]);
  });

  it("category totals add up to 275 and match the catalog's visible categories", () => {
    const c = buildCollection(CATALOG, ledger(...OWNER), null);
    expect(Object.values(c.byCategory).reduce((n, t) => n + t.total, 0)).toBe(275);
    expect(Object.values(c.byCategory).reduce((n, t) => n + t.unlocked, 0)).toBe(17);
    expect(c.byCategory.friends.unlocked).toBe(1);
  });

  it("up next: locked units with measured progress, closest first; recent: newest unlocks first", () => {
    const c = buildCollection(CATALOG, ledger("track:words:1", "badge:firstStep"), achievements({ ...zero, words: 45, reviews: 9 }));
    expect(c.upNext.map((s) => s.unit.id)).toEqual(["track:reviews:1", "track:words:2", "track:words:3"]);
    expect(c.recent.map((s) => s.unit.id)).toEqual(["badge:firstStep", "track:words:1"]);
  });

  it("up next includes trust-gated units too (they unlock as soon as they are reached)", () => {
    const c = buildCollection(CATALOG, new Map(), achievements({ ...zero, longestStreak: 2, reviews: 9 }));
    expect(c.upNext.map((s) => s.unit.id).slice(0, 2)).toEqual(["track:reviews:1", "track:streak:1"]);
  });
});

describe("the card grid: one continuous list", () => {
  it("113 cards (27 tracks, 64 badges, 22 topics) and every one of the 275 ids exactly once", () => {
    const cards = cardsOf(buildCollection(CATALOG, ledger(...OWNER), null));
    expect(cards).toHaveLength(113);
    expect(cards.filter((c) => c.kind === "track")).toHaveLength(27);
    const ids = cards.flatMap(cardIds);
    expect(ids).toHaveLength(275);
    expect(new Set(ids)).toEqual(new Set(CATALOG.units.map((u) => u.id)));
  });

  it("a milestone track is one card with all its levels; the current level counts recorded levels in a row", () => {
    const cards = cardsOf(buildCollection(CATALOG, ledger("track:streak:1", "track:streak:3", "track:reviews:1", "track:reviews:2"), null));
    const track = (key: string) => cards.find((c) => c.kind === "track" && c.key === key)!;
    const streak = track("streak");
    expect(streak.kind === "track" && [streak.levels.length, streak.reached, streak.next?.unit.id]).toEqual([7, 1, "track:streak:2"]);
    const reviews = track("reviews");
    expect(reviews.kind === "track" && [reviews.levels.length, reviews.reached]).toEqual([7, 2]);
    const xp = track("xp");
    expect(xp.kind === "track" && [xp.levels.length, xp.reached, xp.next?.unit.id]).toEqual([7, 0, "track:xp:1"]);
  });

  it("badges and topics are their own cards; secrets stay masked in the grid", () => {
    const cards = cardsOf(buildCollection(CATALOG, new Map(), achievements(zero)));
    const single = (id: string) => cards.find((c) => c.kind === "single" && c.key === id)!;
    expect(single("badge:firstStep").kind).toBe("single");
    expect(single("topic:sport").kind).toBe("single");
    const owl = single("badge:nightOwl");
    expect(owl.kind === "single" && owl.state.status).toBe("secret");
  });
});

describe("grouped as on the original page, and New for 24 hours", () => {
  it("badges, milestones, topics: every card in exactly one group; badges unlocked first; topics unlocked, then progress", () => {
    const c = buildCollection(CATALOG, ledger("badge:friendInviter", "topic:food", "track:reviews:1"), achievements({ ...zero, topicMastered: { sport: 12, travel: 3 } }));
    const g = groupsOf(cardsOf(c));
    expect([g.badges.length, g.milestones.length, g.topics.length]).toEqual([64, 27, 22]);
    expect([...g.badges, ...g.milestones, ...g.topics].flatMap(cardIds)).toHaveLength(275);
    expect(g.badges[0].key).toBe("badge:friendInviter");
    expect(g.badges.every((b) => b.state.unit.kind === "badge") && g.topics.every((t) => t.state.unit.kind === "topic")).toBe(true);
    expect(g.topics.slice(0, 3).map((t) => t.key)).toEqual(["topic:food", "topic:sport", "topic:travel"]);
    expect(g.milestones[0].key).toBe("streak");
  });

  it("New: unlocked less than 24 hours ago (by the ledger's unlocked_at), never for locked ones", () => {
    const now = Date.parse("2026-12-01T12:00:00Z");
    const c = buildCollection(CATALOG, new Map([["badge:firstStep", "2026-12-01T09:00:00Z"], ["badge:comeback", "2026-11-30T11:59:00Z"], ["track:reviews:1", "2026-12-01T11:00:00Z"]]), null);
    const s = (id: string) => c.units.find((u) => u.unit.id === id)!;
    expect(isNewUnlock(s("badge:firstStep"), now)).toBe(true);
    expect(isNewUnlock(s("badge:comeback"), now)).toBe(false);
    expect(isNewUnlock(s("badge:sharpshooter"), now)).toBe(false);
    const reviews = cardsOf(c).find((k) => k.kind === "track" && k.key === "reviews")!;
    expect(isNewCard(reviews, now)).toBe(true);
    expect(isNewCard(reviews, now + 24 * 60 * 60 * 1000)).toBe(false);
  });
});

describe("recently unlocked: dated ledger rows only", () => {
  it("newest first, ties by id, undated (backfilled) and device-reached ones left out, at most 4", () => {
    const rows = new Map<string, string | null>([
      ["badge:weekendWarrior", "2026-11-22T10:00:00Z"],
      ["badge:comeback", "2026-11-22T10:00:00Z"],
      ["badge:firstStep", null], // backfilled: earned before the record existed
      ["track:reviews:1", "2026-11-21T10:00:00Z"],
    ]);
    const c = buildCollection(CATALOG, rows, achievements({ ...zero, words: 1000 }));
    expect(c.recent.map((s) => s.unit.id)).toEqual(["badge:comeback", "badge:weekendWarrior", "track:reviews:1"]);
    const many = buildCollection(CATALOG, new Map(CATALOG.units.slice(0, 9).map((u, i) => [u.id, `2026-11-0${i + 1}T00:00:00Z`])), null);
    expect(many.recent).toHaveLength(4);
  });
});
