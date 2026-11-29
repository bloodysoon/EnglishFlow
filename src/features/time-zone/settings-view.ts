import type { StoredZone, TimeZoneState } from "./time-zone";

// What Settings → Time zone may offer (TimeZoneSettings). Same rules as the mobile screen (time-zone-settings.ts):
// - an offer only with a real device zone, and never when the stored zone couldn't be read;
// - with a stored zone: only when it differs and the server's cooldown allows a change;
// - with none stored: the device's zone, as a confirmed manual registration (when the automatic one couldn't run).
export function settingsView(initial: TimeZoneState, stored: StoredZone | null, device: string | null | undefined) {
  const target = device ?? null;
  const differs = !!stored && !!target && target !== stored.timeZone;
  const canOffer = !!target && initial.kind !== "unavailable" && (stored ? differs && stored.canChange : true);
  return { target, differs, canOffer, cooling: !!stored && !stored.canChange && differs };
}
