"use client";

import { useEffect } from "react";

import { ensureTimeZoneAction } from "@/features/time-zone/actions/time-zone.action";
import { createRegistrar, deviceRegistrableZone, type TimeZoneState } from "@/features/time-zone/time-zone";

// One per browser tab, shared by every platform page: client navigations and re-renders reuse it, so the account's
// zone is read at most once per page load and registered only when none is stored (never changed here).
const registrar = createRegistrar(async (): Promise<TimeZoneState> => {
  const result = await ensureTimeZoneAction(deviceRegistrableZone());
  // Signed out meanwhile: nothing to keep; the next account starts over.
  return result.kind === "not_signed_in" ? { kind: "unavailable" } : result;
});

// Mounted by the platform layout, which only renders for a signed-in learner.
export function TimeZoneRegistrar({ userId }: { userId: string }) {
  useEffect(() => {
    // Errors resolve to "unavailable" inside the registrar: nothing to catch, and learning never waits on it.
    void registrar.ensure(userId);
  }, [userId]);
  return null;
}
