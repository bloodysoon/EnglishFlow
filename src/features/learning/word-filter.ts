import type { MyWord } from "@/features/learning/word-lists";

export const WORD_SORTS = ["due", "newest", "az"] as const;
export type WordSort = (typeof WORD_SORTS)[number];

// Empty string = no filter. Box "queue" = words still waiting, in no box yet.
export type WordFilters = { search: string; sort: WordSort; box: string; level: string; pos: string };

export const boxKey = (word: MyWord) => (word.dueOn === null ? "queue" : String(word.box));

// `words` come newest first (getMyWords).
export function filterWords(words: MyWord[], { search, sort, box, level, pos }: WordFilters): MyWord[] {
  const text = search.trim().toLowerCase();
  const found = words.filter(
    (w) =>
      (!text || w.lemma.toLowerCase().includes(text) || w.translation?.toLowerCase().includes(text)) &&
      (!box || boxKey(w) === box) &&
      (!level || w.level === level) &&
      (!pos || w.partOfSpeech === pos),
  );
  if (sort === "az") return found.sort((a, b) => a.lemma.localeCompare(b.lemma, "en"));
  // ISO dates sort as text; "~" puts waiting words last.
  if (sort === "due") return found.sort((a, b) => ((a.dueOn ?? "~") < (b.dueOn ?? "~") ? -1 : a.dueOn === b.dueOn ? 0 : 1));
  return found;
}
