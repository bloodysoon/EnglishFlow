import { describe, expect, it } from "vitest";

import { filterWords, type WordFilters } from "./word-filter";
import type { MyWord } from "./word-lists";

const word = (lemma: string, rest: Partial<MyWord> = {}): MyWord => ({
  id: lemma,
  lemma,
  partOfSpeech: "noun",
  level: "A1",
  translation: null,
  box: 1,
  dueOn: "2026-12-05",
  custom: false,
  ...rest,
});
const words = [
  word("wait", { dueOn: null, partOfSpeech: "verb" }),
  word("late", { box: 2, level: "B1" }),
  word("early", { dueOn: "2026-12-03", translation: "Devreme" }),
  word("also", { level: null }),
];
const none: WordFilters = { search: "", sort: "newest", box: "", level: "", pos: "" };
const run = (filters: Partial<WordFilters>) => filterWords(words, { ...none, ...filters }).map((w) => w.lemma);

describe("filterWords", () => {
  it("keeps the given order without filters, and never changes the input", () => {
    run({ sort: "az" });
    expect(run({})).toEqual(["wait", "late", "early", "also"]);
  });

  it("sorts by next review (waiting last, ties newest first) and A–Z", () => {
    expect(run({ sort: "due" })).toEqual(["early", "late", "also", "wait"]);
    expect(run({ sort: "az" })).toEqual(["also", "early", "late", "wait"]);
  });

  it("searches the word and its translation", () => {
    expect(run({ search: " DEVR" })).toEqual(["early"]);
    expect(run({ search: "late" })).toEqual(["late"]);
  });

  it("filters by box, queue, level and part of speech", () => {
    expect(run({ box: "1" })).toEqual(["early", "also"]);
    expect(run({ box: "queue" })).toEqual(["wait"]);
    expect(run({ level: "B1" })).toEqual(["late"]);
    expect(run({ pos: "verb" })).toEqual(["wait"]);
  });
});
