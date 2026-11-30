// All 275 achievements as one collection, the same on web and mobile:
// - the catalog is the mobile app's canonical one, generated into catalog-v1.json (never edited here);
// - unlocked = reached by this app's own engine (as on main), or a row in the learner's achievement_unlocks (units only
//   the server measures, and anything recorded earlier); the date is the record's, when there is one;
// - progress toward a locked unit comes from the same engine;
// - a secret stays masked until it is reached or recorded; it counts under Special meanwhile (as on mobile).
// Pure: no imports beyond types, so the cross-platform parity check can load it.

export type CatalogUnit = {
  id: string;
  kind: string; // "badge" | "tier" | "topic"
  category: string;
  secret: boolean;
  name: string;
  description: string;
  threshold: number | null;
  badge?: string;
  track?: string;
  tier?: number;
  tiers?: number;
  topic?: string;
  gated: string | null;
  original: boolean;
};
export type Catalog = { version: number; completionist: string; units: CatalogUnit[] };

// The engine's own evaluation (before the record is applied): what it measures, for progress only.
export type LocalEvaluation = {
  tracks: readonly { id: string; value: number }[];
  topics: readonly { id: string; mastered: number }[];
  badges: Readonly<Record<string, boolean>>;
};

export type UnitState = {
  unit: CatalogUnit;
  status: "unlocked" | "locked" | "secret";
  category: string; // the visible one: a masked secret reads as "special"
  progress: { value: number; target: number } | null;
  hold: "saving" | "gated" | null;
  unlockedAt: string | null;
};
export type Tally = { unlocked: number; total: number };
export type AchievementCollection = {
  ledger: "read" | "unavailable";
  units: UnitState[]; // catalog order
  counts: Tally;
  byCategory: Record<string, Tally>;
  recent: UnitState[]; // ledger rows with a real unlock date, newest first (at most 4)
  upNext: UnitState[]; // locked, closest to done
};

const validTime = (t: unknown): t is string => typeof t === "string" && !Number.isNaN(Date.parse(t));

export function buildCollection(
  catalog: Catalog,
  ledger: ReadonlyMap<string, string | null> | null,
  local: LocalEvaluation | null,
  { recentLimit = 4, upNextLimit = 3 }: { recentLimit?: number; upNextLimit?: number } = {},
): AchievementCollection {
  const value = (u: CatalogUnit): number | null => {
    if (!local || !u.original) return null;
    if (u.kind === "tier") return local.tracks.find((t) => t.id === u.track)?.value ?? null;
    if (u.kind === "topic") return local.topics.find((t) => t.id === u.topic)?.mastered ?? null;
    return null; // badges are yes/no in the engine
  };
  const reached = (u: CatalogUnit): boolean => {
    if (!local || !u.original) return false;
    if (u.kind === "badge") return local.badges[u.badge!] === true;
    const v = value(u);
    return v !== null && u.threshold !== null && v >= u.threshold;
  };

  const units = catalog.units.map((u): UnitState => {
    if (ledger?.has(u.id)) {
      const at = ledger.get(u.id);
      return { unit: u, status: "unlocked", category: u.category, progress: null, hold: null, unlockedAt: validTime(at) ? at : null };
    }
    // Reached on this device: unlocked now, as on main (the date comes once the server records it).
    if (reached(u)) return { unit: u, status: "unlocked", category: u.category, progress: null, hold: null, unlockedAt: null };
    if (u.secret) return { unit: u, status: "secret", category: "special", progress: null, hold: null, unlockedAt: null };
    const v = value(u);
    // A one-step badge has nothing between 0 and done; a track level always shows how far it is.
    const progress = v !== null && u.threshold !== null && (u.threshold > 1 || u.kind === "tier") ? { value: Math.min(v, u.threshold), target: u.threshold } : null;
    return { unit: u, status: "locked", category: u.category, progress, hold: null, unlockedAt: null };
  });

  const counts: Tally = { unlocked: 0, total: 0 };
  const byCategory: Record<string, Tally> = {};
  for (const s of units) {
    counts.total++;
    const c = (byCategory[s.category] ??= { unlocked: 0, total: 0 });
    c.total++;
    if (s.status === "unlocked") {
      counts.unlocked++;
      c.unlocked++;
    }
  }
  // Recently unlocked: ledger rows with their real date only (a backfilled row's date is the first sync's, and a unit
  // reached on this device has no row yet), newest first; ties by id, so the order is stable.
  const recent = units
    .filter((s) => s.status === "unlocked" && s.unlockedAt !== null)
    .sort((a, b) => Date.parse(b.unlockedAt!) - Date.parse(a.unlockedAt!) || (a.unit.id < b.unit.id ? -1 : a.unit.id > b.unit.id ? 1 : 0))
    .slice(0, recentLimit);
  const ratio = (s: UnitState) => s.progress!.value / s.progress!.target;
  const upNext = units
    .filter((s) => s.status === "locked" && s.progress && s.progress.value < s.progress.target)
    .map((s, i) => ({ s, i }))
    .sort((a, b) => ratio(b.s) - ratio(a.s) || a.i - b.i)
    .slice(0, upNextLimit)
    .map(({ s }) => s);
  return { ledger: ledger ? "read" : "unavailable", units, counts, byCategory, recent, upNext };
}

// ------------------------------------------------------------------ the card grid
// One continuous grid: every milestone track is ONE card with all its levels; every badge and topic is its own card.
// Catalog order (a track sits where its first level is). Every catalog id is in exactly one card.
export type TrackCard = {
  kind: "track";
  key: string; // the track id
  levels: UnitState[]; // level 1…n
  reached: number; // recorded levels in a row from level 1: the current level
  next: UnitState | null; // the first level not recorded (null: all done)
};
export type SingleCard = { kind: "single"; key: string; state: UnitState };
export type Card = TrackCard | SingleCard;

export function cardsOf(c: Pick<AchievementCollection, "units">): Card[] {
  const cards: Card[] = [];
  const tracks = new Map<string, TrackCard>();
  for (const s of c.units) {
    if (s.unit.kind === "tier" && s.unit.track) {
      let card = tracks.get(s.unit.track);
      if (!card) {
        card = { kind: "track", key: s.unit.track, levels: [], reached: 0, next: null };
        tracks.set(s.unit.track, card);
        cards.push(card);
      }
      card.levels.push(s);
    } else cards.push({ kind: "single", key: s.unit.id, state: s });
  }
  for (const card of tracks.values()) {
    card.levels.sort((a, b) => (a.unit.tier ?? 0) - (b.unit.tier ?? 0));
    while (card.reached < card.levels.length && card.levels[card.reached].status === "unlocked") card.reached++;
    card.next = card.levels.find((l) => l.status !== "unlocked") ?? null;
  }
  return cards;
}
export const cardIds = (card: Card) => (card.kind === "track" ? card.levels.map((l) => l.unit.id) : [card.state.unit.id]);

// ------------------------------------------------------------------ groups and "new"
// The grid as on the original page: Badges (unlocked first), then Milestones (one card per track, catalog order),
// then Topics (unlocked first, then the most progress). The mobile app groups the same way.
export function groupsOf(cards: readonly Card[]): { badges: SingleCard[]; milestones: TrackCard[]; topics: SingleCard[] } {
  const singles = cards.filter((c): c is SingleCard => c.kind === "single");
  const unlocked = (c: SingleCard) => Number(c.state.status === "unlocked");
  const badges = singles.filter((c) => c.state.unit.kind === "badge").map((c, i) => ({ c, i }));
  const topics = singles.filter((c) => c.state.unit.kind === "topic").map((c, i) => ({ c, i }));
  // Reached but not recorded yet counts as at its target, on both platforms.
  const progress = (c: SingleCard) => (c.state.hold ? (c.state.unit.threshold ?? 0) : (c.state.progress?.value ?? 0));
  return {
    badges: badges.sort((a, b) => unlocked(b.c) - unlocked(a.c) || a.i - b.i).map(({ c }) => c),
    milestones: cards.filter((c): c is TrackCard => c.kind === "track"),
    topics: topics.sort((a, b) => unlocked(b.c) - unlocked(a.c) || progress(b.c) - progress(a.c) || a.i - b.i).map(({ c }) => c),
  };
}

// "New" for 24 hours after it was recorded (the ledger's unlocked_at).
export const NEW_FOR_MS = 24 * 60 * 60 * 1000;
export function isNewUnlock(s: UnitState, now: number): boolean {
  if (s.status !== "unlocked" || !s.unlockedAt) return false;
  const age = now - Date.parse(s.unlockedAt);
  return age >= -5 * 60_000 && age < NEW_FOR_MS; // a few minutes of clock skew still counts as new
}
export const isNewCard = (card: Card, now: number) => (card.kind === "track" ? card.levels.some((l) => isNewUnlock(l, now)) : isNewUnlock(card.state, now));
