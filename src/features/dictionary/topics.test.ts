import { describe, expect, it } from "vitest";

import { parseCardFilters, toggleFilterHref } from "./topics";

describe("card filters", () => {
  it("keeps only known topics and parts of speech", () => {
    expect(parseCardFilters({ topics: "sport,nope,travel", pos: ["verb", "x"] })).toEqual({
      levels: [],
      topics: ["sport", "travel"],
      partsOfSpeech: ["verb"],
    });
    expect(parseCardFilters({})).toEqual({ levels: [], topics: [], partsOfSpeech: [] });
    expect(parseCardFilters({ level: "B1,C2,Z9" }).levels).toEqual(["B1"]);
  });

  it("toggles a value in the URL", () => {
    const filters = { topics: ["sport"], partsOfSpeech: [], levels: [] };
    expect(toggleFilterHref(filters, "topics", "travel")).toBe("/learn/new-words?topics=sport,travel");
    expect(toggleFilterHref(filters, "topics", "sport")).toBe("/learn/new-words");
    expect(toggleFilterHref(filters, "partsOfSpeech", "verb")).toBe("/learn/new-words?topics=sport&pos=verb");
    expect(toggleFilterHref(filters, "topics", null)).toBe("/learn/new-words");
    // One level at a time: picking another replaces it, picking it again clears it.
    expect(toggleFilterHref(filters, "levels", "B1")).toBe("/learn/new-words?level=B1&topics=sport");
    const leveled = { ...filters, levels: ["B1"] };
    expect(toggleFilterHref(leveled, "levels", "C1")).toBe("/learn/new-words?level=C1&topics=sport");
    expect(toggleFilterHref(leveled, "levels", "B1")).toBe("/learn/new-words?topics=sport");
  });
});
