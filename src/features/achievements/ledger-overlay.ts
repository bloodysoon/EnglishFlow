// What is unlocked, on web and mobile alike (as on main): everything the device's engine reaches, plus anything the
// server's permanent record holds (achievement_unlocks: units only the server can measure, and levels reached before).
// This file is byte-identical in both apps (the achievements parity check compares them): no imports, no platform code.
// The server's trust gates still decide what it RECORDS; they no longer hide what the learner has reached. The `gated`
// argument is kept for the callers' shape and is unused; holds are always null.

export type Hold = "gated" | "saving" | null;

type TrackLike = { id: string; value: number; targets: readonly number[]; tier: number; next: number | null; toNext: number };
type TopicLike = { id: string; earned: boolean };
type ResultLike = { tracks: TrackLike[]; badges: Record<string, boolean>; topics: TopicLike[]; unlocked: number; total: number };

export type RecordedResult<R extends ResultLike> = Omit<R, "tracks" | "topics"> & {
  tracks: (R["tracks"][number] & { hold: Hold })[];
  topics: (R["topics"][number] & { hold: Hold })[];
  badgeHolds: Record<keyof R["badges"], Hold>;
};

export function recordedResult<R extends ResultLike>(local: R, recorded: ReadonlySet<string>, _gated: ReadonlySet<string>): RecordedResult<R> {
  const tracks = local.tracks.map((t) => {
    let tier = t.tier; // reached on the device…
    while (tier < t.targets.length && recorded.has(`track:${t.id}:${tier + 1}`)) tier++; // …or recorded beyond it
    const next = t.targets[tier] ?? null;
    const previous = tier > 0 ? t.targets[tier - 1] : 0;
    const toNext = next === null ? 1 : Math.max(0, Math.min(1, (t.value - previous) / (next - previous)));
    return { ...t, tier, next, toNext, hold: null as Hold };
  });
  const badges = Object.fromEntries(Object.entries(local.badges).map(([id, reached]) => [id, reached || recorded.has(`badge:${id}`)])) as R["badges"];
  const badgeHolds = Object.fromEntries(Object.keys(local.badges).map((id) => [id, null])) as Record<keyof R["badges"], Hold>;
  const topics = local.topics.map((t) => ({ ...t, earned: t.earned || recorded.has(`topic:${t.id}`), hold: null as Hold }));

  const unlocked = tracks.reduce((n, t) => n + t.tier, 0) + Object.values(badges).filter(Boolean).length + topics.filter((t) => t.earned).length;
  return { ...local, tracks, badges, badgeHolds, topics, unlocked, total: local.total };
}
