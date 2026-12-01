import {
  Boxes,
  CalendarCheck,
  CalendarDays,
  CheckCircle2,
  Compass,
  Crosshair,
  Crown,
  Flame,
  Footprints,
  GraduationCap,
  Library,
  Medal,
  Moon,
  Sunrise,
  Bird,
  Brush,
  Hourglass,
  NotebookPen,
  SpellCheck,
  Clock,
  PartyPopper,
  Repeat,
  Rocket,
  RotateCcw,
  Sparkles,
  Swords,
  Tag,
  Tags,
  TrendingUp,
  Trophy,
  Users,
  Zap,
  type LucideIcon,
} from "lucide-react";

import type { BadgeId, TrackId } from "@/features/achievements/achievements";

export const trackIcons: Record<TrackId, LucideIcon> = {
  streak: Flame,
  reviews: Repeat,
  mastered: Crown,
  words: Library,
  known: CheckCircle2,
  xp: Zap,
  level: TrendingUp,
  perfectDays: CalendarCheck,
  bestDay: Rocket,
  activeDays: CalendarDays,
  sentences: NotebookPen,
  cleanSentences: SpellCheck,
  tensesUsed: Clock,
  flawlessDay: Sparkles,
  cleanRun: Brush,
  tamer: Swords,
  specialist: Tag,
};

export const badgeIcons: Record<BadgeId, LucideIcon> = {
  firstStep: Footprints,
  comeback: RotateCcw,
  weekendWarrior: PartyPopper,
  sharpshooter: Crosshair,
  allLevels: Compass,
  advanced: GraduationCap,
  fullHouse: Boxes,
  perfectWeek: Medal,
  tenseMaster: Hourglass,
  nightOwl: Moon,
  earlyBird: Sunrise,
  cleanSweep: Brush,
  phoenix: Bird,
};

// The newer catalog units have no icon of their own: their category's, else a trophy.
export const categoryIcons: Record<string, LucideIcon> = { duels: Swords, friends: Users, topics: Tags };
// The category comes from the catalog (CATALOG_BADGES), passed in so client bundles skip the catalog itself.
export const badgeIconOf = (id: string, category = ""): LucideIcon => badgeIcons[id as BadgeId] ?? categoryIcons[category] ?? Trophy;
