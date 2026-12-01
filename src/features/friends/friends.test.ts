import { describe, expect, it } from "vitest";

import { friendEventSchema, friendSchema, friendsByDay, groupFriends, presenceOf, userProfileSchema } from "./friends";

const row = (username: string, kind: string, since: string, stats: unknown = null) => ({
  user_id: "8f14e45f-ceea-4e7a-9f3b-1c2d3e4f5a6b",
  username,
  kind,
  stats,
  since,
});

describe("friendSchema", () => {
  it("maps a friends_list row", () => {
    expect(friendSchema.parse(row("ana", "friend", "2026-11-20T10:00:00+00:00"))).toMatchObject({
      username: "ana",
      kind: "friend",
      stats: null,
    });
  });

  it("hides a broken stats snapshot instead of failing", () => {
    expect(friendSchema.parse(row("ana", "friend", "2026-11-20T10:00:00+00:00", { level: "x" })).stats).toBeNull();
  });

  it("rejects an unknown kind", () => {
    expect(friendSchema.safeParse(row("ana", "enemy", "2026-11-20T10:00:00+00:00")).success).toBe(false);
  });
});

describe("groupFriends", () => {
  const rows = friendSchema.array().parse([
    row("ana", "friend", "2026-11-20T23:30:00-02:00"), // 2026-11-21 in UTC
    row("bob", "friend", "2026-11-21T08:00:00+00:00"),
    row("cid", "incoming", "2026-11-21T09:00:00+00:00"),
  ]);

  it("groups rows by kind", () => {
    const groups = groupFriends(rows);
    expect(groups.friend.map((f) => f.username)).toEqual(["ana", "bob"]);
    expect(groups.incoming.map((f) => f.username)).toEqual(["cid"]);
    expect(groups.blocked).toEqual([]);
  });
});

describe("friendsByDay", () => {
  it("puts each friend on the UTC day the friendship began, once a day", () => {
    const events = friendEventSchema.array().parse([
      { friend_username: "ana", created_at: "2026-11-20T23:30:00-02:00" }, // 2026-11-21 in UTC
      { friend_username: "bob", created_at: "2026-11-21T08:00:00+00:00" },
      { friend_username: "bob", created_at: "2026-11-21T09:00:00+00:00" }, // re-added
      { friend_username: "cid", created_at: "2026-11-22T08:00:00+00:00" },
    ]);
    const names = new Map([...friendsByDay(events)].map(([day, list]) => [day, list.map((f) => f.username)]));
    expect(names).toEqual(
      new Map([
        ["2026-11-21", ["ana", "bob"]],
        ["2026-11-22", ["cid"]],
      ]),
    );
  });
});

describe("userProfileSchema and presenceOf", () => {
  const id = "11111111-2222-4333-8444-555555555555";

  it("reads a private stranger: no stats, days or presence", () => {
    expect(userProfileSchema.parse({ user_id: id, username: "bo", kind: "none", stats: null, days: null, online: null, last_seen_at: null })).toEqual({
      id,
      username: "bo",
      kind: "none",
      stats: null,
      days: null,
      online: null,
      lastSeenAt: null,
    });
  });

  it("reads a friend's days and presence; a broken snapshot hides only the stats", () => {
    const p = userProfileSchema.parse({ user_id: id, username: "ana", kind: "friend", stats: { broken: true }, days: [{ day: "2026-12-01", reviews: 4 }], online: false, last_seen_at: "2026-12-04T09:00:00Z" });
    expect(p.stats).toBeNull();
    expect(p.days).toEqual([{ day: "2026-12-01", reviews: 4 }]);
    expect(presenceOf(p, Date.parse("2026-12-04T12:00:00Z"))).toEqual({ kind: "hours", n: 3 });
  });

  it("says online, minutes, days, or nothing", () => {
    const now = Date.parse("2026-12-04T12:00:00Z");
    expect(presenceOf({ online: true, lastSeenAt: null }, now)).toEqual({ kind: "online" });
    expect(presenceOf({ online: false, lastSeenAt: "2026-12-04T11:50:00Z" }, now)).toEqual({ kind: "minutes", n: 10 });
    expect(presenceOf({ online: false, lastSeenAt: "2026-12-02T12:00:00Z" }, now)).toEqual({ kind: "days", n: 2 });
    expect(presenceOf({ online: null, lastSeenAt: null }, now)).toBeNull();
  });
});
