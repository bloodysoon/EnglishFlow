// Below this many words even the fullest box is not drawn full.
const FULL_BOX_WORDS = 60;

// How many of `max` cards to draw in a box. The learner's fullest box sets the
// scale, so boxes stay comparable in a small collection and in a huge one.
// Any word shows at least one card.
export function boxCards(count: number, fullest: number, max: number): number {
  return Math.ceil((max * count) / Math.max(FULL_BOX_WORDS, fullest));
}
