"use client";

import { useState } from "react";

import { Button } from "@/components/ui/button";
import { ChoiceGroup } from "@/components/ui/choice-group";
import { CEFR_LEVELS, type CefrLevel } from "@/features/dictionary/cefr";
import type { PlatformDictionary } from "@/features/i18n/platform";
import { updateEnglishLevelAction } from "@/features/settings/actions/update-english-level.action";

type Choice = CefrLevel | "unsure";

// The learner's English level (profiles.english_level), saved like the other learning
// settings: pick, then Save. "Not sure" stores nothing (the beginner mix).
export function EnglishLevelForm({
  initial,
  t,
  levels,
  unsure,
  sessionEnded,
  unexpected,
}: {
  initial: CefrLevel | null;
  t: PlatformDictionary["settings"];
  levels: Record<CefrLevel, string>;
  unsure: string;
  sessionEnded: string;
  unexpected: string;
}) {
  const ERRORS = { invalid_data: t.invalidSettings, not_signed_in: sessionEnded, unexpected };
  const [saved, setSaved] = useState<Choice>(initial ?? "unsure");
  const [value, setValue] = useState<Choice>(initial ?? "unsure");
  const [isSaving, setIsSaving] = useState(false);
  const [status, setStatus] = useState<{ kind: "saved" } | { kind: "error"; message: string } | null>(null);

  async function handleSubmit(event: React.SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isSaving || value === saved) return;
    setIsSaving(true);
    setStatus(null);
    try {
      const result = await updateEnglishLevelAction(value === "unsure" ? null : value);
      if (result.success) {
        setSaved(value);
        setStatus({ kind: "saved" });
      } else {
        setStatus({ kind: "error", message: ERRORS[result.error] });
      }
    } catch {
      setStatus({ kind: "error", message: ERRORS.unexpected });
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <ChoiceGroup<Choice>
        name="english-level"
        legend={t.englishLevel}
        description={t.englishLevelDescription}
        columns="grid-cols-2 sm:grid-cols-4"
        value={value}
        onChange={(next) => {
          setValue(next);
          setStatus(null);
        }}
        choices={[
          { value: "unsure" as const, label: unsure, hint: t.englishLevelUnsureHint },
          ...CEFR_LEVELS.map((level) => ({ value: level, label: level, hint: levels[level] })),
        ]}
      />
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        {/* aria-disabled keeps focus here; handleSubmit guards. */}
        <Button type="submit" aria-disabled={isSaving || value === saved}>
          {isSaving ? t.saving : t.save}
        </Button>
        <p role="status" className="text-sm font-black">
          {status?.kind === "saved" && t.saved}
        </p>
      </div>
      {status?.kind === "error" && (
        <p role="alert" className="border-[3px] border-line bg-box-1 p-3 font-semibold text-on-box">
          {status.message}
        </p>
      )}
    </form>
  );
}
