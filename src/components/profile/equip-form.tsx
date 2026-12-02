"use client";

import { useState, type KeyboardEvent, type ReactNode } from "react";
import { Check, ChevronDown, Lock } from "lucide-react";

import { medalStyles } from "@/components/achievements/medals";
import { DialogForm, type FormStatus } from "@/components/profile/form-dialog";
import { ProfileAvatar, TitleRibbon } from "@/components/profile/identity";
import { fill } from "@/features/i18n/locales";
import type { PlatformDictionary } from "@/features/i18n/platform";
import { equipAction } from "@/features/rewards/actions/equip.action";
import { FRAME_LEVELS, LEVEL_TITLES, MEDALS, resolveEquipped, type Equipped } from "@/features/rewards/levels";

type Labels = {
  profile: PlatformDictionary["profile"];
  inventory: PlatformDictionary["inventory"];
  rewards: PlatformDictionary["rewards"];
  medals: PlatformDictionary["achievements"]["medals"];
  sessionEnded: string;
  unexpected: string;
};

const TABS = ["title", "frame"] as const;
type Tab = (typeof TABS)[number];

// A choice in the open tab; `from` is the level it unlocks at (none: always there).
type Choice = { value: string | null; label: string; hint?: string; from?: number; swatch?: ReactNode };

// Pick the title and avatar frame the profile shows. Nothing is saved until Save changes.
export function EquipForm({
  initial,
  level,
  username,
  labels,
}: {
  initial: Equipped;
  level: number;
  username: string | null;
  labels: Labels;
}) {
  const t = labels.inventory;
  const p = labels.profile;
  const ERRORS = { invalid_data: labels.unexpected, locked: t.locked, not_signed_in: labels.sessionEnded, unexpected: labels.unexpected };
  const [draft, setDraft] = useState(initial);
  const [tab, setTab] = useState<Tab>("title");
  const [isSaving, setIsSaving] = useState(false);
  const [status, setStatus] = useState<FormStatus>(null);
  // `initial` is refreshed by the save itself (revalidatePath in equipAction).
  const changed = draft.title !== initial.title || draft.frame !== initial.frame;
  const preview = resolveEquipped(draft, level);

  async function handleSubmit(event: React.SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isSaving || !changed) return;
    setIsSaving(true);
    setStatus(null);
    try {
      const result = await equipAction(draft);
      setStatus(result.success ? { kind: "saved" } : { kind: "error", message: ERRORS[result.error] });
    } catch {
      setStatus({ kind: "error", message: ERRORS.unexpected });
    } finally {
      setIsSaving(false);
    }
  }

  const unlocksAt = (from: number) => fill(labels.rewards.unlocksAt, { level: from });
  const follow: Choice = { value: null, label: t.followLevel, hint: t.followLevelHint };
  const choices: Record<Tab, Choice[]> = {
    title: [follow, ...LEVEL_TITLES.map(({ id, from }) => ({ value: id, label: labels.rewards.titles[id], hint: unlocksAt(from), from }))],
    frame: [
      follow,
      { value: "none", label: t.frameNone },
      ...MEDALS.map((medal) => ({
        value: medal,
        label: labels.medals[medal],
        hint: unlocksAt(FRAME_LEVELS[medal]),
        from: FRAME_LEVELS[medal],
        swatch: <span aria-hidden="true" className={`h-7 w-7 shrink-0 border-[2px] border-line ${medalStyles[medal]}`} />,
      })),
    ],
  };
  const isLocked = (c: Choice) => c.from !== undefined && c.from > level;
  const always = choices[tab].filter((c) => c.from === undefined);
  const unlocked = choices[tab].filter((c) => c.from !== undefined && !isLocked(c)).reverse(); // newest first
  const [next, ...later] = choices[tab].filter(isLocked);

  function switchTab(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    event.preventDefault();
    const other = tab === "title" ? "frame" : "title";
    setTab(other);
    document.getElementById(`customize-tab-${other}`)?.focus();
  }

  return (
    <DialogForm
      onSubmit={handleSubmit}
      isSaving={isSaving}
      changed={changed}
      status={status}
      labels={p}
      fixed={
        <>
          <div className="flex shrink-0 items-center gap-4 border-b-[3px] border-line bg-surface p-3 sm:px-6 sm:py-4">
            <ProfileAvatar username={username} frame={preview.frame} className="h-14 w-14 text-2xl sm:h-20 sm:w-20 sm:text-4xl" />
            <div className="min-w-0">
              <p className="truncate text-lg leading-tight font-black">{username ? `@${username}` : p.noUsername}</p>
              <div className="mt-1">
                <TitleRibbon label={labels.rewards.title} title={labels.rewards.titles[preview.title]} />
              </div>
            </div>
          </div>
          <div role="tablist" aria-label={p.customizeTitle} onKeyDown={switchTab} className="grid shrink-0 grid-cols-2 border-b-[3px] border-line">
            {TABS.map((id) => (
              <button
                key={id}
                id={`customize-tab-${id}`}
                type="button"
                role="tab"
                aria-selected={tab === id}
                aria-controls="customize-panel"
                tabIndex={tab === id ? 0 : -1}
                onClick={() => setTab(id)}
                className={`min-h-12 cursor-pointer px-3 text-sm font-black uppercase not-first:border-l-[3px] not-first:border-line focus-visible:outline-4 focus-visible:-outline-offset-4 focus-visible:outline-fg ${
                  tab === id ? "bg-chip text-on-box" : "bg-raised hover:bg-box-2 hover:text-on-box"
                }`}
              >
                {id === "title" ? p.titlesTab : p.framesTab}
              </button>
            ))}
          </div>
        </>
      }
    >
      <div key={tab} id="customize-panel" role="tabpanel" aria-labelledby={`customize-tab-${tab}`} className="space-y-4">
        {next && (
          <div className="flex items-center gap-x-3 gap-y-1 border-[3px] border-line bg-box-2 max-[359px]:flex-wrap p-3 text-on-box shadow-brutal-sm" data-testid="next-unlock">
            {next.swatch ?? <Lock className="h-5 w-5 shrink-0" strokeWidth={2.5} aria-hidden="true" />}
            <div className="min-w-0 flex-1">
              <p className="text-xs font-black uppercase">{p.nextUnlock}</p>
              <p className="leading-tight font-black wrap-break-word uppercase">{next.label}</p>
            </div>
            <p className="max-w-[45%] text-right text-sm font-bold max-[359px]:max-w-full max-[359px]:basis-full max-[359px]:text-left">{fill(p.reachLevel, { level: next.from! })}</p>
          </div>
        )}

        <fieldset>
          <legend className="sr-only">{tab === "title" ? t.titleLabel : t.frameLabel}</legend>
          <div className="grid grid-cols-1 gap-2.5 min-[400px]:grid-cols-2">
            {[...always, ...unlocked].map((c) => {
              const checked = draft[tab] === c.value;
              return (
                <label
                  key={c.value ?? "follow"}
                  className={`relative flex min-h-14 cursor-pointer items-center gap-2.5 border-[3px] border-line p-2.5 text-sm font-black shadow-brutal-sm has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-primary ${
                    checked ? "bg-chip text-on-box" : "bg-surface hover:bg-canvas"
                  }`}
                >
                  <input
                    type="radio"
                    name={tab}
                    checked={checked}
                    onChange={() => {
                      setDraft({ ...draft, [tab]: c.value });
                      setStatus(null);
                    }}
                    className="sr-only"
                  />
                  {c.swatch}
                  <span className="min-w-0 flex-1">
                    <span className="block leading-tight wrap-break-word uppercase">{c.label}</span>
                    {c.hint && <span className="block text-xs font-bold">{c.hint}</span>}
                  </span>
                  {initial[tab] === c.value && (
                    <span className="shrink-0 border-[2px] border-line bg-primary px-1.5 py-0.5 text-[10px] font-black text-on-primary uppercase">
                      {p.equipped}
                    </span>
                  )}
                  {checked && <Check className="h-4 w-4 shrink-0" strokeWidth={3} aria-hidden="true" />}
                </label>
              );
            })}
          </div>
        </fieldset>

        {later.length > 0 && (
          <details className="group">
            <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 text-sm font-black uppercase [&::-webkit-details-marker]:hidden">
              <Lock className="h-4 w-4 shrink-0" strokeWidth={2.5} aria-hidden="true" />
              {p.lockedItems} · {later.length}
              <ChevronDown
                className="ml-auto h-5 w-5 shrink-0 transition-transform group-open:rotate-180 motion-reduce:transition-none"
                strokeWidth={3}
                aria-hidden="true"
              />
            </summary>
            <ul className="mt-2 grid grid-cols-1 gap-2 min-[400px]:grid-cols-2">
              {later.map((c) => (
                <li key={c.value} className="flex min-h-11 items-center gap-2.5 border-[2px] border-dashed border-line/60 p-2 text-sm text-muted">
                  {c.swatch}
                  <span className="min-w-0 flex-1 leading-tight font-black wrap-break-word uppercase">{c.label}</span>
                  <span className="shrink-0 text-xs font-bold">{c.hint}</span>
                </li>
              ))}
            </ul>
          </details>
        )}
      </div>
    </DialogForm>
  );
}
