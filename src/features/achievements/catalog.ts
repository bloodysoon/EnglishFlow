import json from "./catalog-v1.json";
import type { Catalog, CatalogUnit } from "./collection";

// All 200 achievements, generated from the mobile app's canonical catalog (englishflow-mobile
// scripts/achievements-catalog/export.mjs; its test rejects a stale copy). Never edit catalog-v1.json by hand.
export const CATALOG: Catalog = json as Catalog;

// Every catalog badge (the original ones first, then the newer ones), by badge id: what a learner may pin and what
// the public snapshot lists.
export const CATALOG_BADGES: ReadonlyMap<string, CatalogUnit> = new Map(
  CATALOG.units.filter((u) => u.kind === "badge" && u.badge).map((u) => [u.badge!, u]),
);
export const CATALOG_BADGE_IDS = [...CATALOG_BADGES.keys()] as [string, ...string[]];
