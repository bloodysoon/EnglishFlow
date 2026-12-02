import { describe, expect, it } from "vitest";

import { boxCards } from "./box-fill";

describe("boxCards", () => {
  it("draws nothing in an empty box and at least one card otherwise", () => {
    expect(boxCards(0, 0, 10)).toBe(0);
    expect(boxCards(1, 5000, 10)).toBe(1);
  });

  it("does not draw a small collection as a full box", () => {
    expect(boxCards(3, 3, 10)).toBe(1);
  });

  it("scales by the fullest box", () => {
    expect([16, 24, 59, 48].map((n) => boxCards(n, 59, 10))).toEqual([3, 4, 10, 8]);
    expect([200, 1000].map((n) => boxCards(n, 1000, 10))).toEqual([2, 10]);
  });
});
