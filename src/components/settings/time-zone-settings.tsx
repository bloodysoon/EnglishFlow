"use client";

import { useState, useSyncExternalStore } from "react";

import { Button } from "@/components/ui/button";
import { fill } from "@/features/i18n/locales";
import type { PlatformDictionary } from "@/features/i18n/platform";
import { changeTimeZoneAction } from "@/features/time-zone/actions/time-zone.action";
import { settingsView } from "@/features/time-zone/settings-view";
import { deviceRegistrableZone, type StoredZone, type TimeZoneState } from "@/features/time-zone/time-zone";

type Status = { kind: "updated" } | { kind: "error"; message: string } | null;
// A browser's zone doesn't change while the page is open: nothing to subscribe to.
const noSubscription = () => () => {};
const serverZone = (): string | null | undefined => undefined;

// The account's time zone (read on the server, never changed here without a confirmation), next to this browser's.
// A change, or a first registration the automatic one couldn't make, needs an explicit confirm; the server applies
// its 7-day cooldown and says when the next change is possible.
export function TimeZoneSettings({
  initial,
  dateLocale,
  t,
  sessionEnded,
}: {
  initial: TimeZoneState;
  dateLocale: string;
  t: PlatformDictionary["settings"];
  sessionEnded: string;
}) {
  const [stored, setStored] = useState<StoredZone | null>(initial.kind === "stored" ? initial.stored : null);
  // The server can't know this browser's zone: undefined there (and while hydrating), the real value after.
  const device = useSyncExternalStore(noSubscription, deviceRegistrableZone, serverZone);
  const [confirming, setConfirming] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [status, setStatus] = useState<Status>(null);

  const when = (iso: string) => new Intl.DateTimeFormat(dateLocale, { dateStyle: "medium", timeStyle: "short" }).format(new Date(iso));
  const { target, differs, canOffer, cooling } = settingsView(initial, stored, device);

  async function confirm() {
    if (isSaving || !target) return;
    setIsSaving(true);
    setStatus(null);
    try {
      const result = await changeTimeZoneAction(target);
      if (result.kind === "changed" || result.kind === "unchanged") {
        setStored(result.stored);
        setStatus({ kind: "updated" });
      } else if (result.kind === "cooldown") {
        setStored(result.stored); // another device changed it meanwhile: show what the server holds
        setStatus({ kind: "error", message: fill(t.timeZoneUnavailableUntil, { date: when(result.stored.nextChangeAt) }) });
      } else {
        setStatus({ kind: "error", message: result.kind === "not_signed_in" ? sessionEnded : t.timeZoneFailed });
      }
    } catch {
      setStatus({ kind: "error", message: t.timeZoneFailed });
    } finally {
      setIsSaving(false);
      setConfirming(false);
    }
  }

  return (
    <div className="space-y-5">
      {initial.kind === "unavailable" && (
        <p role="alert" className="border-[3px] border-line bg-box-1 p-3 font-semibold text-on-box">
          {t.timeZoneLoadFailed}
        </p>
      )}

      <dl className="grid gap-4 sm:grid-cols-2">
        <div>
          <dt className="text-sm font-black uppercase text-muted">{t.timeZoneCurrent}</dt>
          <dd className="mt-1 font-black break-words">{initial.kind === "unavailable" && !stored ? "—" : (stored?.timeZone ?? t.timeZoneNotSet)}</dd>
        </div>
        <div>
          <dt className="text-sm font-black uppercase text-muted">{t.timeZoneDevice}</dt>
          <dd className="mt-1 font-black break-words">{device === undefined ? "…" : (device ?? t.timeZoneDeviceUnknown)}</dd>
        </div>
      </dl>

      {differs && <p className="font-semibold">{t.timeZoneDiffers}</p>}
      {stored && (cooling || (!stored.canChange && status?.kind === "updated")) && (
        <p className="text-sm font-semibold text-muted">{fill(t.timeZoneUnavailableUntil, { date: when(stored.nextChangeAt) })}</p>
      )}

      {canOffer && !confirming && (
        <Button variant="secondary" onClick={() => (setConfirming(true), setStatus(null))}>
          {fill(stored ? t.timeZoneUpdate : t.timeZoneUse, { zone: target! })}
        </Button>
      )}

      {confirming && target && (
        <div className="space-y-4 border-[3px] border-dashed border-line p-4">
          <p className="font-semibold">{fill(t.timeZoneConfirmHint, { zone: target })}</p>
          <div className="flex flex-col gap-3 sm:flex-row">
            {/* aria-disabled keeps focus here; confirm() guards. */}
            <Button onClick={() => void confirm()} aria-disabled={isSaving}>
              {isSaving ? t.saving : t.timeZoneConfirm}
            </Button>
            <Button variant="secondary" onClick={() => setConfirming(false)} aria-disabled={isSaving}>
              {t.timeZoneCancel}
            </Button>
          </div>
        </div>
      )}

      <p role="status" className="text-sm font-black">
        {status?.kind === "updated" && t.timeZoneUpdated}
      </p>
      {status?.kind === "error" && (
        <p role="alert" className="border-[3px] border-line bg-box-1 p-3 font-semibold text-on-box">
          {status.message}
        </p>
      )}
    </div>
  );
}
