// achievements-sync Edge Function (Deno). PROPOSAL ONLY: not deployed. Its logic is ./sync.ts (Node-tested);
// tests/edge.local.mjs runs this file under Deno against a local stand-in.
//
// POST, "Authorization: Bearer <learner JWT>". The body is never read. Responds with the learner's
// authoritative unlock list, or 401 / 403 / 405 / 409 / 429 (Retry-After) / 500 / 503.
//
// config.toml: [functions.achievements-sync] verify_jwt = true where the project's signing keys allow it.
// The function verifies the token itself either way (auth.getUser), so it is safe with verify_jwt = false
// (required by Supabase for asymmetric JWT signing keys).
//
// Deployed from english-app/supabase/functions/achievements-sync, a verbatim vendored copy of this file and its
// import graph: node scripts/achievements-sync-bundle/vendor.mjs (bundle.test.ts rejects a stale copy).
import { createClient } from "npm:@supabase/supabase-js@2";

import { PROVIDERS } from "./providers.ts";
import { bearerToken, projectKeys, respond, syncAchievements } from "./sync.ts";

const REQUEST_TIMEOUT_MS = 8_000; // per database / auth request
const keys = projectKeys((n) => Deno.env.get(n));

// Every request this function makes is bounded.
const timed: typeof fetch = (input, init) => {
  const signal = init?.signal ? AbortSignal.any([init.signal, AbortSignal.timeout(REQUEST_TIMEOUT_MS)]) : AbortSignal.timeout(REQUEST_TIMEOUT_MS);
  return fetch(input, { ...init, signal });
};
const options = { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } };
// The secret key: only achievement_sync_claim and achievement_grant (sync.ts). Never sent to the client.
const service = keys ? createClient(keys.url, keys.secret, { ...options, global: { fetch: timed } }) : null;

const json = (status: number, body: unknown, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store", ...headers } });

Deno.serve(async (req) => {
  if (req.method !== "POST") return json(405, { error: "method_not_allowed" }, { Allow: "POST" });
  if (!keys || !service) return json(500, { error: "failed" }); // misconfigured: say nothing more
  const token = bearerToken(req.headers.get("Authorization"));
  if (!token) return json(401, { error: "not_signed_in" });

  // Reads run as the learner: RLS and the RPCs' auth.uid() apply.
  const user = createClient(keys.url, keys.publishable, { ...options, global: { headers: { Authorization: `Bearer ${token}` }, fetch: timed } });
  // Verify exactly this token with the auth server: signature, expiry, project, revoked session, deleted user.
  const { data, error } = await user.auth.getUser(token);
  if (error || !data.user) {
    const down = error?.name === "AuthRetryableFetchError" || (typeof error?.status === "number" && error.status >= 500);
    return json(down ? 503 : 401, { error: down ? "unavailable" : "not_signed_in" });
  }
  if (data.user.is_anonymous) return json(403, { error: "anonymous_not_allowed" });

  const outcome = await syncAchievements({ user, service, userId: data.user.id, today: new Date().toISOString().slice(0, 10), providers: PROVIDERS }).catch(
    () => ({ ok: false as const, failure: "failed" as const }),
  );
  if (!outcome.ok) console.error(JSON.stringify({ fn: "achievements-sync", failure: outcome.failure })); // no ids, tokens or keys
  const r = respond(outcome);
  return json(r.status, r.body, r.headers);
});
