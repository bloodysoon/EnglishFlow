// All 200 achievements as one collection, the same on web and mobile:
// - the catalog is the mobile app's canonical one, generated into catalog-v1.json (never edited here);
// - unlocked = a row in the learner's achievement_unlocks (the permanent record), nothing else;
// - progress toward a locked unit comes from this app's own engine, where it measures that unit (original tiers and
//   topics); it never unlocks anything. Reached but not recorded = a hold note: "saving" (the next sync records it)
//   or "gated" (the server waits for a trusted check);
// - a secret stays masked until it is recorded; it counts under Special meanwhile (as on mobile).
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
  recent: UnitState[]; // newest unlocks first
  upNext: UnitState[]; // locked, closest to done
};

const validTime = (t: unknown): t is string => typeof t === "string" && !Number.isNaN(Date.parse(t));

export function buildCollection(
  catalog: Catalog,
  ledger: ReadonlyMap<string, string | null> | null,
  local: LocalEvaluation | null,
  { recentLimit = 5, upNextLimit = 3 }: { recentLimit?: number; upNextLimit?: number } = {},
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
    if (u.secret) return { unit: u, status: "secret", category: "special", progress: null, hold: null, unlockedAt: null };
    const v = value(u);
    const progress = v !== null && u.threshold !== null && u.threshold > 1 ? { value: Math.min(v, u.threshold), target: u.threshold } : null;
    const hold = reached(u) ? (u.gated ? "gated" : "saving") : null;
    return { unit: u, status: "locked", category: u.category, progress, hold, unlockedAt: null };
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
  const time = (s: UnitState) => (s.unlockedAt ? Date.parse(s.unlockedAt) : -Infinity);
  const recent = units
    .filter((s) => s.status === "unlocked")
    .sort((a, b) => time(b) - time(a) || (a.unit.id < b.unit.id ? -1 : a.unit.id > b.unit.id ? 1 : 0))
    .slice(0, recentLimit);
  const ratio = (s: UnitState) => s.progress!.value / s.progress!.target;
  const upNext = units
    // Not behind a closed trust check: learning more can't unlock those yet.
    .filter((s) => s.status === "locked" && s.hold === null && !s.unit.gated && s.progress && s.progress.value < s.progress.target)
    .map((s, i) => ({ s, i }))
    .sort((a, b) => ratio(b.s) - ratio(a.s) || a.i - b.i)
    .slice(0, upNextLimit)
    .map(({ s }) => s);
  return { ledger: ledger ? "read" : "unavailable", units, counts, byCategory, recent, upNext };
}
