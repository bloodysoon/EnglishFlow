"use server";

import { createClient } from "@/lib/supabase/server";
import { changeTimeZone, ensureTimeZone, registrableZone, type ChangeResult, type TimeZoneState } from "../time-zone";

// Both run as the signed-in learner: the RPCs use auth.uid(), never an id from here. The zone is re-checked on the
// server (registrableZone) and again by set_my_time_zone (pg_timezone_names); nothing else from the browser is used.

// The automatic first registration (TimeZoneRegistrar): reads the stored zone and registers the browser's only when
// none exists. An existing zone is never changed here.
export async function ensureTimeZoneAction(device: unknown): Promise<TimeZoneState | { kind: "not_signed_in" }> {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return { kind: "not_signed_in" };
    return await ensureTimeZone(supabase, registrableZone(device));
  } catch {
    return { kind: "unavailable" };
  }
}

// Settings, after the learner confirmed. The server decides whether the 7-day cooldown allows it.
export async function changeTimeZoneAction(zone: unknown): Promise<ChangeResult | { kind: "not_signed_in" }> {
  const valid = registrableZone(zone);
  if (!valid) return { kind: "failed" };
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return { kind: "not_signed_in" };
    return await changeTimeZone(supabase, valid);
  } catch {
    return { kind: "failed" };
  }
}
