// All 200 catalog-v1 achievements as one collection, for the screens. Pure: no React, navigation or Supabase.
//
// Inputs (all for ONE signed-in account):
//   - the original 101: the engine's result (achievements.ts) and the parts that couldn't be read (achievements-api);
//   - the other 99: evaluateNew (evaluate-v1.ts);
//   - the permanent record: that account's achievement_unlocks rows, or null when they couldn't be read.
//
// A unit's status, strongest first. The server's ledger alone unlocks: what this device evaluates is progress.
//   recorded     a ledger row exists (the only thing that makes an achievement permanent; its date is unlocked_at)
//   saving       reached on this device, nothing blocks it, not recorded yet: the next achievements sync records it
//   locked       not earned; progress only where it is really measured (null otherwise, never a made-up 0)
//   unavailable  can't be decided here, with the reason (needs server data, data not loaded, a trust check, …);
//                a unit reached on this device but kept behind a closed trust check is here too ("gate:<source>")
//   hidden       an unearned secret: no name, rule, progress, reason or real category (publicView); never searchable
// The secrecy is the app's presentation only: the catalog ships in the app bundle and can be read from it.
import { unchecked, type AchievementsData, type Part } from "./achievements-api.ts";
import type { Achievements } from "./achievements.ts";
import { closestGoals } from "./achievements.ts";
import { CATALOG, CATALOG_VERSION, COMPLETIONIST_ID, COMPLETIONIST_V1, visibleUnit, type CatalogUnit, type Category } from "./catalog.ts";
import { recordedResult, type RecordedResult } from "./ledger-overlay.ts";
import { coverage, evaluateNew, publicView, type ExtraInputs, type Hardening, type UnitResult } from "./evaluate-v1.ts";

export type Status = "recorded" | "saving" | "locked" | "unavailable" | "hidden";
export const STATUSES: readonly Status[] = ["recorded", "saving", "locked", "unavailable", "hidden"];

// One achievement_unlocks row as Supabase returns it (the learner can read only their own rows: RLS).
export type LedgerRow = { achievement_id: string; unlocked_at: string; catalog_version?: number | null };
// The ledger read for an account; null when it couldn't be read (offline, error, not loaded yet).
export type Ledger = { userId: string; rows: readonly LedgerRow[] } | null;

export type UnitView = {
  id: string;
  kind: CatalogUnit["kind"];
  category: Category; // the visible one: a hidden secret reads as "special"
  name: string;
  description: string;
  hidden: boolean;
  status: Status;
  progress: { value: number; target: number } | null;
  reason: string | null; // why it is unavailable
  gated: Hardening; // the trust source it waits for, when known (the server refuses to store it until trusted)
  recordedAt: string | null; // achievement_unlocks.unlocked_at, nothing else
};

export type Counts = Record<Status, number> & { total: number };
export type Issues = {
  unknownLedgerIds: string[]; // ledger rows whose id isn't in this catalog (ignored)
  duplicateLedgerIds: string[]; // the same id twice in one read (counted once)
  badTimestamps: string[]; // a row without a valid unlocked_at (recorded, but no date shown)
  missingResults: string[]; // catalog units no evaluator reported (shown unavailable)
  duplicateResults: string[]; // units reported twice (the first wins)
  otherAccountLedger: boolean; // a ledger read for another account was handed in (ignored)
  catalogMismatch: boolean; // the server's catalog version isn't this app's
};

export type Collection = {
  catalogVersion: number;
  ledger: "read" | "unavailable"; // "unavailable": nothing is shown as recorded, and the screen should say why
  units: UnitView[]; // catalog order
  counts: Counts;
  percent: number; // recorded / total, 0–100, one decimal: from the ledger only
  byCategory: Record<Category, Counts>; // by visible category
  recent: UnitView[]; // recorded, newest first
  completionist: { recorded: number; required: number }; // its prerequisites with a ledger row
  issues: Issues;
};

const emptyCounts = (): Counts => ({ total: 0, recorded: 0, saving: 0, locked: 0, unavailable: 0, hidden: 0 });
const validTime = (t: unknown): t is string => typeof t === "string" && t.length > 0 && !Number.isNaN(Date.parse(t));

// The original 101 (since 0) as unit results, from the engine's own outputs. Earned stays earned even when another
// part failed (what the engine still reports is genuine); an unearned unit fed by a part that couldn't be read is
// "unavailable: unchecked", not locked.
export function evaluateOriginal(result: Achievements, missing: readonly Part[]): UnitResult[] {
  const skip = unchecked(missing);
  return CATALOG.filter((u) => u.since === 0).map((u): UnitResult => {
    const { hardening } = coverage(u);
    if (u.kind === "badge") {
      const id = u.badge as keyof Achievements["badges"];
      if (result.badges[id]) return { id: u.id, status: "earned", progress: null, hardening };
      if (skip.badges.has(id)) return { id: u.id, status: "unavailable", reason: "unchecked" };
      return { id: u.id, status: "locked", progress: null, hardening }; // the engine measures badges as yes/no only
    }
    if (u.kind === "tier") {
      const t = result.tracks.find((x) => x.id === u.track);
      if (!t) return { id: u.id, status: "unavailable", reason: "unchecked" };
      if (t.tier >= u.tier) return { id: u.id, status: "earned", progress: null, hardening };
      if (skip.tracks.has(t.id)) return { id: u.id, status: "unavailable", reason: "unchecked" };
      return { id: u.id, status: "locked", progress: { value: Math.min(t.value, u.threshold), target: u.threshold }, hardening };
    }
    const topic = result.topics.find((x) => x.id === u.topic);
    if (!topic) return { id: u.id, status: "unavailable", reason: "unchecked" };
    if (topic.earned) return { id: u.id, status: "earned", progress: null, hardening };
    if (skip.topics) return { id: u.id, status: "unavailable", reason: "unchecked" };
    return { id: u.id, status: "locked", progress: { value: Math.min(topic.mastered, u.threshold), target: u.threshold }, hardening };
  });
}

export function buildCollection(input: {
  userId: string;
  original: readonly UnitResult[];
  additional: readonly UnitResult[];
  ledger: Ledger;
  serverCatalogVersion?: number | null;
  recentLimit?: number;
}): Collection {
  const issues: Issues = { unknownLedgerIds: [], duplicateLedgerIds: [], badTimestamps: [], missingResults: [], duplicateResults: [], otherAccountLedger: false, catalogMismatch: false };
  const known = new Set(CATALOG.map((u) => u.id));

  // The ledger, only for this account.
  let ledger = input.ledger;
  if (ledger && ledger.userId !== input.userId) {
    issues.otherAccountLedger = true;
    ledger = null;
  }
  const recorded = new Map<string, string | null>(); // id → unlocked_at (earliest valid), or null
  for (const row of ledger?.rows ?? []) {
    const id = row.achievement_id;
    if (!known.has(id)) {
      if (!issues.unknownLedgerIds.includes(id)) issues.unknownLedgerIds.push(id);
      continue;
    }
    const at = validTime(row.unlocked_at) ? row.unlocked_at : null;
    if (!at && !issues.badTimestamps.includes(id)) issues.badTimestamps.push(id);
    if (recorded.has(id)) {
      if (!issues.duplicateLedgerIds.includes(id)) issues.duplicateLedgerIds.push(id);
      const prev = recorded.get(id) ?? null;
      if (at && (!prev || Date.parse(at) < Date.parse(prev))) recorded.set(id, at);
      continue;
    }
    recorded.set(id, at);
  }

  // One result per unit; the first report wins.
  const results = new Map<string, UnitResult>();
  for (const r of [...input.original, ...input.additional]) {
    if (!known.has(r.id)) continue;
    if (results.has(r.id)) {
      if (!issues.duplicateResults.includes(r.id)) issues.duplicateResults.push(r.id);
      continue;
    }
    results.set(r.id, r);
  }

  const units = CATALOG.map((u): UnitView => {
    if (recorded.has(u.id)) {
      const v = visibleUnit(u, true);
      return { ...base(u, v), status: "recorded", progress: null, reason: null, gated: null, recordedAt: recorded.get(u.id) ?? null };
    }
    let r = results.get(u.id);
    if (!r) {
      issues.missingResults.push(u.id);
      r = { id: u.id, status: "unavailable", reason: "not evaluated" };
    }
    // Reached here but not recorded: never shown as unlocked. A secret stays secret; a trust check keeps it
    // unavailable (the server refuses to record it); otherwise the next sync saves it.
    if (r.status === "earned") {
      const gate = r.hardening;
      if (u.secret) r = { id: u.id, status: "locked", progress: null, hardening: gate };
      else if (gate) return { ...base(u, visibleUnit(u, true)), status: "unavailable", progress: null, reason: `gate:${gate}`, gated: gate, recordedAt: null };
      else return { ...base(u, visibleUnit(u, true)), status: "saving", progress: null, reason: null, gated: null, recordedAt: null };
    }
    const p = publicView(r); // the existing masking rules
    if (p.hidden) return { ...base(u, p), status: "hidden", progress: null, reason: null, gated: null, recordedAt: null };
    const gated = "hardening" in r ? r.hardening : null;
    return { ...base(u, p), status: p.status as Status, progress: p.progress, reason: p.reason, gated, recordedAt: null };
  });

  const counts = emptyCounts();
  const byCategory = Object.fromEntries([...new Set(CATALOG.map((u) => u.category)), "special"].map((c) => [c, emptyCounts()])) as Record<Category, Counts>;
  for (const v of units) {
    counts.total++;
    counts[v.status]++;
    byCategory[v.category].total++;
    byCategory[v.category][v.status]++;
  }
  const time = (v: UnitView) => (v.recordedAt ? Date.parse(v.recordedAt) : -Infinity);
  const recent = units
    .filter((v) => v.status === "recorded")
    .sort((a, b) => time(b) - time(a) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
    .slice(0, input.recentLimit ?? 5);
  if (input.serverCatalogVersion != null && input.serverCatalogVersion !== CATALOG_VERSION) issues.catalogMismatch = true;

  return {
    catalogVersion: CATALOG_VERSION,
    ledger: ledger ? "read" : "unavailable",
    units,
    counts,
    percent: Math.floor((counts.recorded / counts.total) * 1000) / 10,
    byCategory,
    recent,
    completionist: { recorded: COMPLETIONIST_V1.filter((id) => recorded.has(id)).length, required: COMPLETIONIST_V1.length },
    issues,
  };
}

function base(u: CatalogUnit, v: { name: string; description: string; category: Category; hidden: boolean }) {
  return { id: u.id, kind: u.kind, category: v.category, name: v.name, description: v.description, hidden: v.hidden };
}

// Search over what may be shown: hidden secrets never match (not even their placeholder text).
export function searchCollection(c: Collection, query: string): UnitView[] {
  const q = query.trim().toLowerCase();
  if (!q) return c.units.filter((v) => !v.hidden);
  return c.units.filter((v) => !v.hidden && (v.name.toLowerCase().includes(q) || v.description.toLowerCase().includes(q)));
}

export const isCompletionist = (v: UnitView) => v.id === COMPLETIONIST_ID;

// The catalog-v1 inputs beyond the engine's aren't read by the app yet: every one is "not read", so the units that
// need them are unavailable (never zero progress). Filled in as those reads are added.
export const NO_EXTRA_INPUTS: ExtraInputs = {
  wordsByLevel: null, wordsByType: null, wordsByTopic: null, ownWords: null, introducedPerDay: null, friendsEver: null,
  friendDays: null, sentences: null, promotions: null, mastery: null, frozenDays: null,
};

// One snapshot of the screen's data → the 200-unit collection. `readFor`: the account the data was read for;
// `viewer`: the signed-in account now (a mismatch shows no record: the ledger belongs to someone else).
export function collectionOf(data: AchievementsData, readFor: string, viewer: string): Collection {
  return buildCollection({
    userId: viewer,
    original: evaluateOriginal(data.result, data.missing),
    additional: evaluateNew(data.input, data.result, data.missing, NO_EXTRA_INPUTS),
    ledger: data.ledgerRows ? { userId: readFor, rows: data.ledgerRows } : null,
    serverCatalogVersion: data.serverCatalogVersion,
  });
}

// ------------------------------------------------------------------ what the screen shows

// The ids the server keeps behind a trust check (achievement_catalog.trust_source): reached here, never recorded
// until that check exists.
export const GATED_IDS: ReadonlySet<string> = new Set(CATALOG.filter((u) => coverage(u).hardening !== null).map((u) => u.id));

export type ShownData = Omit<AchievementsData, "result"> & { result: RecordedResult<Achievements> };

// The screen's data with the permanent record deciding every unlock (ledger-overlay.ts, shared with the web): the
// device's own evaluation stays as progress only, and goals skip levels that are held (they can't be finished by
// learning more). The sync keeps using the device's evaluation (`data`), never this.
export function shownData(data: AchievementsData): ShownData {
  const recorded = new Set((data.ledgerRows ?? []).map((r) => r.achievement_id));
  const result = recordedResult(data.result, recorded, GATED_IDS);
  return { ...data, result, goals: closestGoals(result.tracks.filter((t) => t.hold === null)) };
}
