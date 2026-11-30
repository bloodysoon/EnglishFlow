import { describe, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";

import { getMyLedger } from "./queries";

// A stand-in client: the two reads getMyLedger makes.
const client = (rows: unknown[]) =>
  ({
    from: (table: string) => ({
      select: () =>
        table === "achievement_unlocks" ? Promise.resolve({ data: rows, error: null }) : { not: () => Promise.resolve({ data: [], error: null }) },
    }),
  }) as unknown as SupabaseClient;

describe("getMyLedger", () => {
  it("a backfilled row (found on the first sync, earned earlier) is recorded but undated, so it never reads as New", async () => {
    const l = await getMyLedger(
      client([
        { achievement_id: "badge:firstStep", unlocked_at: "2026-11-30T10:00:00Z", source: "backfill" },
        { achievement_id: "badge:comeback", unlocked_at: "2026-11-30T11:00:00Z", source: "sync" },
      ]),
    );
    expect([...l.recorded].sort()).toEqual(["badge:comeback", "badge:firstStep"]);
    expect(l.unlockedAt.get("badge:firstStep")).toBeNull();
    expect(l.unlockedAt.get("badge:comeback")).toBe("2026-11-30T11:00:00Z");
  });
});
