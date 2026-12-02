import { describe, expect, it } from "vitest";

import { parseCrumb, trailChange } from "./trail";

describe("trailChange", () => {
  const click = { from: "/dashboard", to: "/achievements", crumb: null, inMenu: false };

  it("remembers the page a link was clicked on", () => {
    expect(trailChange(click)).toBe("set");
  });

  it("starts afresh from the menu", () => {
    expect(trailChange({ ...click, inMenu: true })).toBe("clear");
  });

  it("never points two pages at each other", () => {
    expect(trailChange({ from: "/friends/ana", to: "/friends", crumb: "/friends", inMenu: false })).toBe("keep");
  });

  it("leaves the same page, the dashboard and admin alone", () => {
    expect(trailChange({ ...click, to: "/dashboard" })).toBe("keep");
    expect(trailChange({ ...click, from: "/learn/boxes", to: "/learn/boxes" })).toBe("keep");
    expect(trailChange({ ...click, from: "/admin/word-sets", to: "/admin/word-sets/travel" })).toBe("keep");
  });
});

describe("parseCrumb", () => {
  it("accepts only links inside the app", () => {
    expect(parseCrumb('{"href":"/learn/boxes?box=2","label":"Boxes"}')).toEqual({ href: "/learn/boxes?box=2", label: "Boxes" });
    for (const raw of [null, "oops", "{}", '{"href":"//evil.com","label":"x"}', '{"href":"javascript:1","label":"x"}']) {
      expect(parseCrumb(raw)).toBeNull();
    }
  });
});
