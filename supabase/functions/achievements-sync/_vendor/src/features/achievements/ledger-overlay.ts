// The server's permanent record decides what is unlocked, on web and mobile alike. This file is byte-identical in
// both apps (the achievements parity check compares them): it has no imports and no platform code.
//
// In: the device's own evaluation of the achievement rules (the same engine on both platforms, used for progress),
// the ids recorded in achievement_unlocks for this learner, and the ids the server keeps behind a trust check
// (achievement_catalog.trust_source). Out: the same shape, where only recorded ids are unlocked. Something reached on
// the device but not recorded is never shown as unlocked; it is held, and says why:
//   "gated"   a trust check Elevo can't make safely yet: the server refuses to record it until then;
//   "saving"  nothing blocks it: the next achievements sync records it.
// Progress values stay the device's (they're shown as progress, never as an unlock).

export type Hold = "gated" | "saving" | null;

type TrackLike = { id: string; value: number; targets: readonly number[]; tier: number; next: number | null; toNext: number };
type TopicLike = { id: string; earned: boolean };
type ResultLike = { tracks: TrackLike[]; badges: Record<string, boolean>; topics: TopicLike[]; unlocked: number; total: number };

export type RecordedResult<R extends ResultLike> = Omit<R, "tracks" | "topics"> & {
  tracks: (R["tracks"][number] & { hold: Hold })[];
  topics: (R["topics"][number] & { hold: Hold })[];
  badgeHolds: Record<keyof R["badges"], Hold>;
};

export function recordedResult<R extends ResultLike>(local: R, recorded: ReadonlySet<string>, gated: ReadonlySet<string>): RecordedResult<R> {
  const hold = (id: string, reached: boolean): Hold => (!reached || recorded.has(id) ? null : gated.has(id) ? "gated" : "saving");

  const tracks = local.tracks.map((t) => {
    let tier = 0;
    while (tier < t.targets.length && recorded.has(`track:${t.id}:${tier + 1}`)) tier++;
    const next = t.targets[tier] ?? null;
    const previous = tier > 0 ? t.targets[tier - 1] : 0;
    const toNext = next === null ? 1 : Math.max(0, Math.min(1, (t.value - previous) / (next - previous)));
    return { ...t, tier, next, toNext, hold: next === null ? null : hold(`track:${t.id}:${tier + 1}`, t.value >= next) };
  });
  const badges = Object.fromEntries(Object.keys(local.badges).map((id) => [id, recorded.has(`badge:${id}`)])) as R["badges"];
  const badgeHolds = Object.fromEntries(Object.entries(local.badges).map(([id, reached]) => [id, hold(`badge:${id}`, reached)])) as Record<keyof R["badges"], Hold>;
  const topics = local.topics.map((t) => ({ ...t, earned: recorded.has(`topic:${t.id}`), hold: hold(`topic:${t.id}`, t.earned) }));

  const unlocked = tracks.reduce((n, t) => n + t.tier, 0) + Object.values(badges).filter(Boolean).length + topics.filter((t) => t.earned).length;
  return { ...local, tracks, badges, badgeHolds, topics, unlocked, total: local.total };
}
