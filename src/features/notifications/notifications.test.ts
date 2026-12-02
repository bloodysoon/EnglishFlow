import { describe, expect, it } from "vitest";

import { mergeSeen, readSeenKeys, unseenNotices, type AchievementNotice } from "./notifications";

const notice = (key: string): AchievementNotice => ({ key, kind: "badge", title: key });

describe("unseenNotices", () => {
  const all = [notice("badge:firstStep"), notice("track:streak:1"), notice("track:streak:2")];

  it("stays quiet on a first visit", () => {
    expect(unseenNotices(all, null)).toEqual([]);
  });

  it("returns only what was not seen", () => {
    expect(unseenNotices(all, ["badge:firstStep", "track:streak:1"]).map((n) => n.key)).toEqual(["track:streak:2"]);
  });
});

describe("seen on the account", () => {
  it("counts what any device has shown", () => {
    expect(mergeSeen(["badge:a"], ["badge:a", "badge:b"])).toEqual(["badge:a", "badge:b"]);
    expect(mergeSeen(null, ["badge:b"])).toEqual(["badge:b"]);
    expect(mergeSeen(null, null)).toBeNull();
  });

  it("reads only a valid record", () => {
    expect(readSeenKeys({ dueWords: true, seen: ["badge:a", 1] })).toEqual(["badge:a"]);
    expect(readSeenKeys({ dueWords: true })).toBeNull();
    expect(readSeenKeys(null)).toBeNull();
  });
});
