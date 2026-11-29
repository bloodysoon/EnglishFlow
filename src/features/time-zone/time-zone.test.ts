import { describe, expect, it } from "vitest";

import { en } from "@/features/i18n/platform/en";
import { id } from "@/features/i18n/platform/id";
import { ro } from "@/features/i18n/platform/ro";
import { ru } from "@/features/i18n/platform/ru";
import { settingsView } from "./settings-view";
import { changeTimeZone, createRegistrar, ensureTimeZone, parseStored, registrableZone, type TimeZoneState } from "./time-zone";

// A stand-in for the server's rules (my_time_zone / set_my_time_zone, tested on PostgreSQL in
// englishflow-mobile/backend-proposals/achievement-sources/tests): one current zone, a change only 7 days after the last.
const DAY = 86_400_000;
function server(opts: { fail?: Set<string>; offline?: boolean } = {}) {
  const s = { zone: null as null | { tz: string; from: number }, now: Date.parse("2026-12-01T10:00:00Z"), writes: 0, calls: [] as string[] };
  const next = () => new Date(s.zone!.from + 7 * DAY).toISOString().replace(".000Z", "+00:00");
  const client = {
    async rpc(fn: string, args?: Record<string, unknown>) {
      s.calls.push(fn);
      if (opts.offline) throw new TypeError("Failed to fetch");
      if (opts.fail?.has(fn)) return { data: null, error: { message: "boom" } };
      if (fn === "my_time_zone") return { data: s.zone && { time_zone: s.zone.tz, next_change_at: next(), can_change: s.zone.from + 7 * DAY <= s.now }, error: null };
      const tz = args!.p_tz as string;
      if (s.zone && s.zone.tz === tz) return { data: { status: "unchanged", time_zone: tz, next_change_at: next() }, error: null };
      if (s.zone && s.zone.from + 7 * DAY > s.now) return { data: { status: "cooldown", time_zone: s.zone.tz, next_change_at: next() }, error: null };
      s.zone = { tz, from: s.now };
      s.writes++;
      return { data: { status: "set", time_zone: tz, next_change_at: next() }, error: null };
    },
  };
  return { s, client, at: () => new Date(s.now) };
}

describe("learner time zone", () => {
  it("registers the browser zone on the first visit; later visits only read", async () => {
    const { s, client, at } = server();
    expect(await ensureTimeZone(client, "Europe/Chisinau", at())).toEqual({
      kind: "stored",
      stored: { timeZone: "Europe/Chisinau", nextChangeAt: "2026-12-08T10:00:00+00:00", canChange: false },
      device: "Europe/Chisinau",
      differs: false,
    });
    for (let i = 0; i < 5; i++) await ensureTimeZone(client, "Europe/Chisinau", at());
    expect(s.writes).toBe(1);
    expect(s.calls.filter((c) => c === "set_my_time_zone")).toHaveLength(1);
  });

  it("never changes the stored zone when travelling; it only offers a change", async () => {
    const { s, client, at } = server();
    await ensureTimeZone(client, "Europe/Chisinau", at());
    s.now += 30 * DAY;
    const away = await ensureTimeZone(client, "Asia/Tokyo", at());
    expect(away).toMatchObject({ kind: "stored", differs: true, stored: { timeZone: "Europe/Chisinau", canChange: true } });
    expect(s.writes).toBe(1);
  });

  it("applies a confirmed change only after the cooldown, then starts a new one", async () => {
    const { s, client, at } = server();
    await ensureTimeZone(client, "Europe/Chisinau", at());
    s.now += 3 * DAY;
    expect(await changeTimeZone(client, "Asia/Tokyo", at())).toMatchObject({ kind: "cooldown", stored: { timeZone: "Europe/Chisinau", nextChangeAt: "2026-12-08T10:00:00+00:00" } });
    s.now += 5 * DAY;
    expect(await changeTimeZone(client, "Asia/Tokyo", at())).toMatchObject({ kind: "changed", stored: { timeZone: "Asia/Tokyo", canChange: false } });
    expect((await changeTimeZone(client, "Asia/Tokyo", at())).kind).toBe("unchanged");
    expect(s.writes).toBe(2);
  });

  it("lets two devices registering at once agree on the server's zone without overwriting it", async () => {
    const { s, client, at } = server();
    const both = await Promise.all([ensureTimeZone(client, "Europe/Chisinau", at()), ensureTimeZone(client, "Asia/Tokyo", at())]);
    expect(s.writes).toBe(1);
    expect(both.map((r) => (r.kind === "stored" ? r.stored.timeZone : null))).toEqual([s.zone!.tz, s.zone!.tz]);
    expect(both.filter((r) => r.kind === "stored" && r.differs)).toHaveLength(1);
    for (let i = 0; i < 3; i++) await Promise.all([ensureTimeZone(client, "Europe/Chisinau", at()), ensureTimeZone(client, "Asia/Tokyo", at())]);
    expect(s.writes).toBe(1);
  });

  it("never blocks or writes blindly on failures, so the next visit can retry", async () => {
    const offline = server({ offline: true });
    expect(await ensureTimeZone(offline.client, "Europe/Chisinau", offline.at())).toEqual({ kind: "unavailable" });
    const missing = server({ fail: new Set(["my_time_zone"]) });
    expect(await ensureTimeZone(missing.client, "Europe/Chisinau", missing.at())).toEqual({ kind: "unavailable" });
    expect(missing.s.writes).toBe(0);
    const writeFails = server({ fail: new Set(["set_my_time_zone"]) });
    expect(await ensureTimeZone(writeFails.client, "Europe/Chisinau", writeFails.at())).toEqual({ kind: "unavailable" });
    expect(parseStored({ time_zone: "UTC" })).toBeUndefined();
    expect((await changeTimeZone(offline.client, "Asia/Tokyo")).kind).toBe("failed");
  });

  it("registers only a real browser zone, never the UTC fallback", async () => {
    expect(registrableZone("Europe/Chisinau")).toBe("Europe/Chisinau");
    expect(registrableZone("UTC")).toBe("UTC");
    for (const bad of [undefined, "", "Mars/Base", "x".repeat(65), 42]) expect(registrableZone(bad)).toBeNull();
    const { s, client, at } = server();
    expect(await ensureTimeZone(client, registrableZone(undefined), at())).toEqual({ kind: "none" });
    expect((await changeTimeZone(client, "Mars/Base", at())).kind).toBe("failed");
    expect(s.calls.includes("set_my_time_zone")).toBe(false);
  });
});

// The app-level coordinator (TimeZoneRegistrar in the platform layout).
function counted(results: TimeZoneState[]) {
  const calls: string[] = [];
  const pending: (() => void)[] = [];
  return {
    calls,
    open: () => pending.splice(0).forEach((release) => release()),
    run: async (userId: string): Promise<TimeZoneState> => {
      calls.push(userId);
      await new Promise<void>((r) => pending.push(r));
      return results[Math.min(calls.length - 1, results.length - 1)];
    },
  };
}
const STORED: TimeZoneState = { kind: "stored", stored: { timeZone: "Europe/Chisinau", nextChangeAt: "2026-12-08T10:00:00+00:00", canChange: false }, device: "Europe/Chisinau", differs: false };

describe("TimeZoneRegistrar coordination", () => {
  it("shares one call across re-renders and Strict Mode, and calls nothing again once settled (client navigations)", async () => {
    const c = counted([STORED]);
    const r = createRegistrar(c.run);
    const all = [r.ensure("u1"), r.ensure("u1"), r.ensure("u1")];
    c.open();
    expect(await Promise.all(all)).toEqual([STORED, STORED, STORED]);
    for (let i = 0; i < 5; i++) expect(await r.ensure("u1")).toEqual(STORED);
    expect(c.calls).toEqual(["u1"]);
  });

  it("retries after a failure on the next page load, and treats a thrown error as unavailable", async () => {
    const c = counted([{ kind: "unavailable" }, STORED]);
    const r = createRegistrar(c.run);
    const first = r.ensure("u1");
    c.open();
    expect(await first).toEqual({ kind: "unavailable" });
    const second = r.ensure("u1");
    c.open();
    expect(await second).toEqual(STORED);
    expect(await createRegistrar(async () => Promise.reject(new Error("network"))).ensure("u1")).toEqual({ kind: "unavailable" });
  });

  it("starts over for another account (switch or sign-out then sign-in)", async () => {
    const c = counted([STORED]);
    const r = createRegistrar(c.run);
    const both = [r.ensure("u1"), r.ensure("u2")];
    c.open();
    await Promise.all(both);
    r.reset();
    const again = r.ensure("u2");
    c.open();
    await again;
    expect(c.calls).toEqual(["u1", "u2", "u2"]);
  });

  it("registers once across repeated loads and never changes the zone when the browser moves", async () => {
    const { s, client, at } = server();
    let device = "Europe/Chisinau";
    const r = createRegistrar(() => ensureTimeZone(client, device, at()));
    await Promise.all([r.ensure("u1"), r.ensure("u1")]);
    device = "Asia/Tokyo";
    for (let i = 0; i < 4; i++) await r.ensure("u1");
    expect([s.writes, s.zone!.tz, s.calls.length]).toEqual([1, "Europe/Chisinau", 2]);
  });
});

describe("Settings → Time zone view", () => {
  const stored = (timeZone: string, canChange: boolean) => ({ timeZone, nextChangeAt: "2026-12-08T10:00:00+00:00", canChange });
  const read = (z: ReturnType<typeof stored>): TimeZoneState => ({ kind: "stored", stored: z, device: null, differs: false });

  it("offers a confirmed first registration only with a real browser zone", () => {
    expect(settingsView({ kind: "none" }, null, "Europe/Chisinau")).toMatchObject({ canOffer: true, differs: false });
    expect(settingsView({ kind: "none" }, null, null).canOffer).toBe(false);
    expect(settingsView({ kind: "none" }, null, undefined).canOffer).toBe(false); // not detected yet (hydrating)
  });

  it("offers a change only when the zones differ and the server's cooldown allows it", () => {
    const z = stored("Europe/Chisinau", true);
    expect(settingsView(read(z), z, "Europe/Chisinau")).toMatchObject({ canOffer: false, differs: false });
    const cooling = stored("Europe/Chisinau", false);
    expect(settingsView(read(cooling), cooling, "Asia/Tokyo")).toMatchObject({ canOffer: false, differs: true, cooling: true });
    expect(settingsView(read(z), z, "Asia/Tokyo")).toMatchObject({ canOffer: true, differs: true, cooling: false, target: "Asia/Tokyo" });
  });

  it("offers nothing when the stored zone couldn't be read", () => {
    expect(settingsView({ kind: "unavailable" }, null, "Asia/Tokyo").canOffer).toBe(false);
  });
});

describe("time-zone strings", () => {
  const keys = Object.keys(en.settings).filter((k) => k.startsWith("timeZone"));
  it("exist in every locale, translated (not copied from English)", () => {
    expect(keys).toHaveLength(16);
    for (const [name, dict] of Object.entries({ ru, ro, id })) {
      for (const k of keys) {
        const text = (dict.settings as Record<string, unknown>)[k];
        expect(text, `${name}.${k}`).toBeTruthy();
        expect(text, `${name}.${k} is still English`).not.toBe((en.settings as Record<string, unknown>)[k]);
      }
    }
  });
});
