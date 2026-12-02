import { longestStreak } from "@/features/learning/statistics";
import { tenseCoverage, type PracticeRow } from "@/features/writing/history";
import { TENSES } from "@/features/writing/tenses";
import { TRACKS } from "./achievements";

// The server does not record units built on practice sentences or streaks yet (achievement_catalog.trust_source), so
// the permanent record has no date for them, although this app's engine already unlocks them. Their dates are replayed
// here from the learner's own data, with the engine's rules. For display only: never stored, and a recorded date wins.
// `practice` is oldest first. Local-time badges (nightOwl, earlyBird) can't be replayed from this data and stay undated.
export function replayedUnlockDates(practice: PracticeRow[], streakDays: string[]): Map<string, string> {
  const dates = new Map<string, string>();
  const first = (id: string, at: string) => {
    if (!dates.has(id)) dates.set(id, at);
  };
  const reach = (track: "sentences" | "cleanSentences" | "tensesUsed" | "streak", value: number, at: string) =>
    TRACKS[track].forEach((target, i) => {
      if (value >= target) first(`track:${track}:${i + 1}`, at);
    });

  let clean = 0;
  const tensed: PracticeRow[] = [];
  practice.forEach((row, i) => {
    const noIssues = row.issues.length === 0;
    reach("sentences", i + 1, row.created_at);
    if (noIssues && row.tense_ok !== false) reach("cleanSentences", ++clean, row.created_at);
    if (noIssues && row.tense_ok === true) {
      tensed.push(row);
      const { tensesUsed, wordTenses } = tenseCoverage(tensed);
      reach("tensesUsed", tensesUsed, row.created_at);
      if (wordTenses >= TENSES.length) first("badge:tenseMaster", row.created_at);
    }
  });

  const days = [...new Set(streakDays)].sort();
  days.forEach((day, i) => reach("streak", longestStreak(days.slice(0, i + 1))?.length ?? 0, `${day}T00:00:00Z`));
  return dates;
}
