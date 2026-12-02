import { describe, expect, it } from "vitest";

import { boxStats } from "./box-stats";
import type { MyWord } from "./word-lists";

const word = (id: string, dueOn: string | null): MyWord => ({ id, lemma: id, partOfSpeech: "", level: null, translation: null, box: 3, dueOn, custom: false });
const review = (wordId: string, day: string, remembered = true) => ({ wordId, remembered, at: `${day}T00:00:00+00:00` });

describe("boxStats", () => {
  it("counts only this box's words: due (today or overdue), recall, and the last 7 days including today", () => {
    const words = [word("a", "2026-12-01"), word("b", "2026-12-02"), word("c", "2026-12-03")];
    const reviews = [review("a", "2026-12-02"), review("a", "2026-11-26", false), review("b", "2026-11-25"), review("b", "2026-11-10"), review("other", "2026-12-02", false)];
    expect(boxStats(words, reviews, "2026-12-02")).toEqual({ total: 3, due: 2, recall: 0.75, week: 2 });
  });

  it("has no recall rate without reviews", () => {
    expect(boxStats([], [review("a", "2026-12-02")], "2026-12-02")).toEqual({ total: 0, due: 0, recall: null, week: 0 });
  });
});
