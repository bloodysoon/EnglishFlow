import { z } from "zod";

import { publicStatsSchema } from "@/features/profile/profile";

export const friendIdSchema = z.uuid();

// Status codes friend_request() returns (supabase/migrations/…_friends.sql).
export const REQUEST_RESULTS = ["sent", "accepted", "already", "not_found", "self", "no_username", "blocked", "limit"] as const;
export type RequestResult = (typeof REQUEST_RESULTS)[number];

export const FRIEND_KINDS = ["friend", "incoming", "outgoing", "blocked"] as const;
export type FriendKind = (typeof FRIEND_KINDS)[number];

// One row of friends_list(). A broken stats snapshot hides the stats, not the friend.
export const friendSchema = z
  .object({
    user_id: z.uuid(),
    username: z.string(),
    kind: z.enum(FRIEND_KINDS),
    stats: publicStatsSchema.nullable().catch(null),
    since: z.string(),
  })
  .transform((r) => ({ id: r.user_id, username: r.username, kind: r.kind, stats: r.stats, since: r.since }));

export type Friend = z.output<typeof friendSchema>;

// user_profile() (…_user_profile.sql): anyone, by username. The server sends
// stats and days only for friends or public profiles, and online only for friends.
export const PROFILE_KINDS = ["self", ...FRIEND_KINDS, "none"] as const;
export type ProfileKind = (typeof PROFILE_KINDS)[number];

export const userProfileSchema = z
  .object({
    user_id: z.uuid(),
    username: z.string(),
    kind: z.enum(PROFILE_KINDS),
    stats: publicStatsSchema.nullable().catch(null),
    days: z.array(z.object({ day: z.string(), reviews: z.number() })).nullable().catch(null),
    online: z.boolean().nullable().catch(null),
    last_seen_at: z.string().nullable().catch(null),
  })
  .transform((r) => ({
    id: r.user_id,
    username: r.username,
    kind: r.kind,
    stats: r.stats,
    days: r.days,
    online: r.online,
    lastSeenAt: r.last_seen_at,
  }));

export type UserProfile = z.output<typeof userProfileSchema>;

// Online now, or how long ago a friend was seen; null when not told or never seen.
export type Presence = { kind: "online" } | { kind: "minutes" | "hours" | "days"; n: number } | null;
export function presenceOf(p: Pick<UserProfile, "online" | "lastSeenAt">, now: number = Date.now()): Presence {
  if (p.online) return { kind: "online" };
  if (!p.lastSeenAt) return null;
  const min = Math.max(1, Math.round((now - Date.parse(p.lastSeenAt)) / 60_000));
  if (min < 60) return { kind: "minutes", n: min };
  if (min < 24 * 60) return { kind: "hours", n: Math.round(min / 60) };
  return { kind: "days", n: Math.round(min / (24 * 60)) };
}

export function groupFriends(rows: Friend[]): Record<FriendKind, Friend[]> {
  const groups: Record<FriendKind, Friend[]> = { friend: [], incoming: [], outgoing: [], blocked: [] };
  for (const r of rows) groups[r.kind].push(r);
  return groups;
}

// One row of friend_events: who became my friend, and when.
export const friendEventSchema = z
  .object({ friend_username: z.string(), created_at: z.string() })
  .transform((r) => ({ username: r.friend_username, at: r.created_at }));

export type FriendEvent = z.output<typeof friendEventSchema>;

// The friends made each UTC day (the timeline's days are UTC too), oldest
// first. Once per friend a day: unfriending and adding again logs twice.
export function friendsByDay(events: FriendEvent[]): Map<string, FriendEvent[]> {
  const days = new Map<string, FriendEvent[]>();
  for (const e of events) {
    const day = new Date(e.at).toISOString().slice(0, 10);
    const list = days.get(day) ?? [];
    if (!list.some((f) => f.username === e.username)) days.set(day, [...list, e]);
  }
  return days;
}
