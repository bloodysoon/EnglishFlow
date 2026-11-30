import json from "./catalog-v1.json";
import type { Catalog } from "./collection";

// All 200 achievements, generated from the mobile app's canonical catalog (englishflow-mobile
// scripts/achievements-catalog/export.mjs; its test rejects a stale copy). Never edit catalog-v1.json by hand.
export const CATALOG: Catalog = json as Catalog;
