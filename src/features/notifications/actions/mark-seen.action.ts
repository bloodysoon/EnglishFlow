"use server";

import { z } from "zod";

import { logSupabaseError } from "@/lib/supabase/log-error";
import { createClient } from "@/lib/supabase/server";
import { readSeenKeys } from "../notifications";

const keysSchema = z.array(z.string().regex(/^[\w:-]{1,64}$/)).max(1000);

// Remembers on the account which achievement notices were shown, so no other device shows them again.
// Kept in notification_prefs: both apps keep the keys they don't know there.
// shortcut: read-then-write; a save elsewhere in between loses its keys until this browser's next visit adds them back.
export async function markSeenAction(input: unknown): Promise<void> {
  const parsed = keysSchema.safeParse(input);
  if (!parsed.success) return;

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return;

  // RLS limits both to the learner's own row.
  const { data, error } = await supabase.from("profiles").select("notification_prefs").eq("id", user.id).maybeSingle();
  if (error || !data) {
    if (error) logSupabaseError("[Notifications] Reading what was seen failed", error);
    return;
  }
  const stored = readSeenKeys(data.notification_prefs);
  const seen = [...new Set([...(stored ?? []), ...parsed.data])];
  if (stored && seen.length === stored.length) return;

  const saved = await supabase.from("profiles").update({ notification_prefs: { ...data.notification_prefs, seen } }).eq("id", user.id);
  if (saved.error) logSupabaseError("[Notifications] Saving what was seen failed", saved.error);
}
