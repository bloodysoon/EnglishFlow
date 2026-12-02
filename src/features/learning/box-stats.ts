import type { ReviewEvent } from "@/features/learning/queries";
import { addDays } from "@/features/learning/stats";
import type { MyWord } from "@/features/learning/word-lists";

export const RECALL_DAYS = 30;
const WEEK_DAYS = 7;

// The numbers of one box. `words` are the ones in it now, and the reviews counted are those words' reviews
// (a word brings its past along when it moves). `reviews` reach back RECALL_DAYS.
export function boxStats(words: MyWord[], reviews: ReviewEvent[], today: string) {
  const ids = new Set(words.map((w) => w.id));
  const own = reviews.filter((r) => ids.has(r.wordId));
  const weekStart = addDays(today, 1 - WEEK_DAYS);
  return {
    total: words.length,
    due: words.filter((w) => w.dueOn !== null && w.dueOn <= today).length,
    // null: nothing reviewed, so there is no rate.
    recall: own.length > 0 ? own.filter((r) => r.remembered).length / own.length : null,
    week: own.filter((r) => r.at.slice(0, 10) >= weekStart).length,
  };
}
