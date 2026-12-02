import { ADVANCED_MIN, CLEAN_SWEEP, COMEBACK_GAP, PERFECT_WEEK, PHOENIX_FALLS, SHARPSHOOTER, type BadgeId } from "@/features/achievements/achievements";
import { CATALOG_BADGES } from "@/features/achievements/catalog";
import { fill } from "@/features/i18n/locales";
import type { PlatformDictionary } from "@/features/i18n/platform";
import { TENSES } from "@/features/writing/tenses";

// Numbers the badge descriptions mention, from the rules themselves.
export const badgeValues: Partial<Record<BadgeId, Record<string, number>>> = {
  comeback: { n: COMEBACK_GAP },
  sharpshooter: { pct: SHARPSHOOTER.accuracy * 100, n: SHARPSHOOTER.minReviews },
  advanced: { n: ADVANCED_MIN },
  perfectWeek: { n: PERFECT_WEEK },
  tenseMaster: { n: TENSES.length },
  cleanSweep: { n: CLEAN_SWEEP },
  phoenix: { n: PHOENIX_FALLS },
};

// The original badges keep their translations; the newer ones use the catalog's own (English) text.
export const badgeNameOf = (id: string, a: PlatformDictionary["achievements"]) =>
  a.badgeList[id as BadgeId]?.name ?? CATALOG_BADGES.get(id)?.name ?? id;

export const badgeDescriptionOf = (id: string, a: PlatformDictionary["achievements"]) => {
  const own = a.badgeList[id as BadgeId]?.description;
  return own ? fill(own, badgeValues[id as BadgeId] ?? {}) : (CATALOG_BADGES.get(id)?.description ?? "");
};
