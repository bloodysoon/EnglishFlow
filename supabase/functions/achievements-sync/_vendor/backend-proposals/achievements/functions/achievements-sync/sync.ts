// The achievements-sync Edge Function's logic, without Deno or HTTP so Node
// tests it. PROPOSAL ONLY: not deployed.
//
// 1. Claim a sync slot (achievement_sync_claim, service role): at most one
//    sync per learner per 60 s starts, BEFORE any read. Atomic in SQL.
// 2. Read the learner's data *as the learner* (their JWT), in one parallel
//    round: the apps' engine inputs plus each trusted server-statistics
//    provider (duel stats, achievement sources), each read exactly once.
// 3. Evaluate with the apps' own engine (assembleAchievements + achievements,
//    the code that matches the web); providers decide only their own units.
// 4. Hand the ids to achievement_grant (service role), which re-checks every
//    id, applies the trust gates and alone decides The Completionist.
//
// Nothing from the request body is read: no user id, progress, time zone or
// ids. Read-only towards the learner's data: no use_streak_freezes, no rarity.

import type { SupabaseClient } from "@supabase/supabase-js";

import { assembleAchievements, type Part, type Responses } from "../../../../src/features/achievements/achievements-api.ts";
import { HARD_WORDS_LIMIT, SENTENCE_ROW_CAP, type Achievements } from "../../../../src/features/achievements/achievements.ts";
import { CATALOG_VERSION, COMPLETIONIST_ID } from "../../../../src/features/achievements/catalog.ts";

// The catalog ids the engine says are earned: earned badges, every reached
// tier (track:<id>:1 … :tier), earned topics.
export function earnedIds(result: Achievements): string[] {
  const badges = Object.entries(result.badges).filter(([, earned]) => earned).map(([id]) => `badge:${id}`);
  const tiers = result.tracks.flatMap((t) => Array.from({ length: t.tier }, (_, i) => `track:${t.id}:${i + 1}`));
  const topics = result.topics.filter((t) => t.earned).map((t) => `topic:${t.id}`);
  return [...badges, ...tiers, ...topics].sort();
}

// The engine counts these in a local time zone: never stored from the engine
// (the server's zone history decides them, behind the time_zone gate).
const LOCAL_TIME = new Set(["badge:nightOwl", "badge:earlyBird"]);

const isDay = (v: unknown): v is string => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v);

// The apps' reads (achievements-api loadAchievements), as the learner. The
// engine's local-time counts use UTC: their ids are dropped anyway (LOCAL_TIME).
export async function readSources(user: SupabaseClient, userId: string): Promise<Responses> {
  const sentences = () => user.from("practice_sentences");
  const [statistics, summary, profile, hardWords, extras, all, clean, tensed] = await Promise.all([
    user.rpc("my_statistics"),
    user.rpc("my_learning_summary"),
    user.from("profiles").select("frozen_days").eq("id", userId).maybeSingle(),
    user.rpc("my_hard_words", { p_limit: HARD_WORDS_LIMIT, p_offset: 0 }),
    user.rpc("my_achievement_extras", { p_tz: "UTC" }),
    sentences().select("id", { count: "exact", head: true }).eq("user_id", userId),
    sentences().select("id", { count: "exact", head: true }).eq("user_id", userId).eq("issues", "[]").or("tense_ok.is.null,tense_ok.is.true"),
    sentences().select("word_id, tense").eq("user_id", userId).eq("issues", "[]").eq("tense_ok", true).limit(SENTENCE_ROW_CAP),
  ]);
  const stored = profile.error ? null : (profile.data as { frozen_days?: unknown } | null)?.frozen_days;
  return {
    statistics,
    summary,
    frozenDays: Array.isArray(stored) ? stored.filter(isDay) : null,
    hardWords,
    extras,
    // Rarity is display-only: never read for a sync.
    rarity: { data: null, error: null },
    sentences: all,
    cleanSentences: clean,
    tensed,
  };
}

// A trusted server-statistics source, read as the learner. It may only decide
// the units it declares (`ids`); anything else it returns is dropped. A failed
// or malformed read reports `missing` (unavailable), never zero.
export type Provider = {
  name: string;
  ids: readonly string[];
  read: (user: SupabaseClient) => Promise<{ ids: string[]; missing?: string }>;
};

export type GrantResult = {
  catalog_version: number;
  throttled: boolean;
  granted: string[];
  rejected: string[];
  unlocked: { id: string; at: string; source: "sync" | "backfill" }[];
};
export type Failure = "offline" | "failed" | "grant_failed" | "unavailable" | "catalog_mismatch";
export type SyncOutcome =
  | { ok: true; grant: GrantResult; missing: (Part | string)[] }
  | { ok: false; failure: "throttled"; retryAfter: number }
  | { ok: false; failure: Failure };

type Claim = { claimed: boolean; retry_after: number };
const isClaim = (v: unknown): v is Claim =>
  !!v && typeof v === "object" && typeof (v as Claim).claimed === "boolean" && Number.isFinite((v as Claim).retry_after);

// A failed essential read grants nothing. A failed optional read (or provider)
// only lowers what is found, so everything still reported earned is genuine
// and may be stored; the rest waits for a later sync.
export async function syncAchievements(deps: {
  user: SupabaseClient;
  service: SupabaseClient;
  userId: string;
  today: string;
  providers?: readonly Provider[];
}): Promise<SyncOutcome> {
  // 1. The throttle, before any read. Unknown state fails closed.
  const claim = await deps.service.rpc("achievement_sync_claim", { p_user: deps.userId }).then(
    (r) => (r.error || !isClaim(r.data) ? null : r.data),
    () => null,
  );
  if (!claim) return { ok: false, failure: "unavailable" };
  if (!claim.claimed) return { ok: false, failure: "throttled", retryAfter: Math.max(1, Math.ceil(claim.retry_after)) };

  // 2. One parallel round of reads.
  const providers = deps.providers ?? [];
  let sources: Responses;
  let extra: { ids: string[]; missing?: string }[];
  try {
    [sources, extra] = await Promise.all([
      readSources(deps.user, deps.userId),
      Promise.all(
        providers.map(async (p) => {
          const own = new Set(p.ids);
          const out = await p.read(deps.user).catch(() => ({ ids: [] as string[], missing: p.name }));
          return { ids: (Array.isArray(out.ids) ? out.ids : []).filter((id) => own.has(id)), missing: out.missing ? p.name : undefined };
        }),
      ),
    ]);
  } catch {
    return { ok: false, failure: "offline" };
  }

  // 3. Evaluate.
  const read = assembleAchievements(sources, deps.today);
  if (!read.ok) return { ok: false, failure: read.failure };
  const ids = new Set([...earnedIds(read.data.result).filter((id) => !LOCAL_TIME.has(id)), ...extra.flatMap((e) => e.ids)]);
  ids.delete(COMPLETIONIST_ID); // decided by achievement_grant from stored rows only

  // 4. The one write.
  const { data, error } = await deps.service.rpc("achievement_grant", { p_user: deps.userId, p_ids: [...ids].sort(), p_version: CATALOG_VERSION });
  if (error) return { ok: false, failure: /achievement_catalog_mismatch/.test(String((error as { message?: unknown }).message)) ? "catalog_mismatch" : "grant_failed" };
  if (!data) return { ok: false, failure: "grant_failed" };
  return { ok: true, grant: data as GrantResult, missing: [...read.data.missing, ...extra.flatMap((e) => (e.missing ? [e.missing] : []))] };
}

// ------------------------------------------------------------------ HTTP-side helpers (pure)

// "Bearer <JWT>": three base64url parts, bounded. Anything else is refused
// before the auth server is asked (API keys, garbage, oversized headers).
export function bearerToken(header: string | null): string | null {
  const m = /^Bearer ([A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)$/.exec(header ?? "");
  return m && m[1].length <= 8192 ? m[1] : null;
}

// The project's keys, new API keys first (SUPABASE_*_KEYS JSON, "default"),
// then the legacy names, as delete-account reads them. null when absent.
export function projectKeys(env: (name: string) => string | undefined): { url: string; publishable: string; secret: string } | null {
  const pick = (json: string, legacy: string) => {
    try {
      const v = (JSON.parse(env(json) ?? "null") as Record<string, unknown> | null)?.default;
      if (typeof v === "string" && v) return v;
    } catch {
      // fall through
    }
    return env(legacy) || null;
  };
  const url = env("SUPABASE_URL");
  const publishable = pick("SUPABASE_PUBLISHABLE_KEYS", "SUPABASE_ANON_KEY");
  const secret = pick("SUPABASE_SECRET_KEYS", "SUPABASE_SERVICE_ROLE_KEY");
  return url && publishable && secret ? { url, publishable, secret } : null;
}

// The HTTP answer for an outcome: minimal, no internal detail.
export function respond(outcome: SyncOutcome): { status: number; body: unknown; headers?: Record<string, string> } {
  if (outcome.ok) {
    return {
      status: 200,
      body: {
        catalogVersion: outcome.grant.catalog_version,
        unlocked: outcome.grant.unlocked.map((u) => ({ id: u.id, at: u.at })),
        granted: outcome.grant.granted,
        missing: outcome.missing,
      },
    };
  }
  if (outcome.failure === "throttled") return { status: 429, body: { error: "throttled", retryAfter: outcome.retryAfter }, headers: { "Retry-After": String(outcome.retryAfter) } };
  const status = { offline: 503, unavailable: 503, catalog_mismatch: 409, failed: 500, grant_failed: 500 }[outcome.failure];
  return { status, body: { error: outcome.failure } };
}
