"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";

import { Button } from "@/components/ui/button";
import { ChoiceGroup } from "@/components/ui/choice-group";
import { Input, Label } from "@/components/ui/input";
import type { Topic } from "@/features/dictionary/topics";
import { rememberLocale } from "@/features/i18n/client";
import {
  fill,
  LOCALE_NAMES,
  LOCALES,
  type Locale,
} from "@/features/i18n/locales";
import type { PlatformDictionary } from "@/features/i18n/platform";
import { plural } from "@/features/i18n/plural";
import { updateProfileAction } from "@/features/profile/actions/update-profile.action";
import { usernameSchema } from "@/features/profile/profile";
import { updateEnglishLevelAction } from "@/features/settings/actions/update-english-level.action";
import { updateLearningSettingsAction } from "@/features/settings/actions/update-learning-settings.action";
import {
  MAX_DAILY_GOAL,
  type LearningSettings,
} from "@/features/settings/schemas";

const LEVELS = ["A1", "A2", "B1", "B2", "C1", "C2", "unsure"] as const;
type Level = (typeof LEVELS)[number];
const TONES = ["bg-box-1", "bg-box-2", "bg-box-3", "bg-box-4"];
const MAX_TOPICS = 3;
// Steps: 1 profile, 2 level, 3 topics, 4 goals, 5 ready.
const STEPS = 5;

// Unsaved choices (nickname, CEFR self-estimate, topics) survive a reload in this tab only:
// the level is saved to the profile at the end (profiles.english_level); topics have no column yet.
type Dictionary = Pick<
  PlatformDictionary,
  "welcome" | "profile" | "settings" | "common" | "dashboard" | "topics"
>;

const DRAFT_KEY = "elevo-welcome-draft";

// First-run setup on /welcome: profile → English level → topics → daily goals → ready.
// Every step after the profile can be skipped.
// The nickname is saved last: having one is what marks setup as done (the
// platform layout sends learners without one back here).
type Props = {
  locale: Locale;
  suggestedName: string;
  learning: LearningSettings;
  goalOptions: number[];
  maxGoal: number;
  // Topics that have dictionary words, in TOPICS order.
  topicsInUse: Topic[];
  t: Dictionary;
};

const noop = () => () => {};

// The draft lives in sessionStorage, so the steps render in the browser only.
export function WelcomeForm(props: Props) {
  const hydrated = useSyncExternalStore(
    noop,
    () => true,
    () => false,
  );
  if (hydrated) return <Flow {...props} />;
  return (
    <p
      role="status"
      className="w-full max-w-xl border-[3px] border-line bg-raised p-6 font-semibold text-muted shadow-brutal sm:p-8"
    >
      {props.t.common.loading}
    </p>
  );
}

function readDraft(): {
  username?: unknown;
  level?: unknown;
  topics?: unknown;
} {
  try {
    return JSON.parse(sessionStorage.getItem(DRAFT_KEY) ?? "null") ?? {};
  } catch {
    return {};
  }
}

function Flow({
  locale,
  suggestedName,
  learning,
  goalOptions,
  maxGoal,
  topicsInUse,
  t,
}: Props) {
  const w = t.welcome;
  const router = useRouter();
  const params = useSearchParams();
  const headingRef = useRef<HTMLHeadingElement>(null);
  const firstRender = useRef(true);

  const [username, setUsername] = useState(() => {
    const saved = readDraft().username;
    return typeof saved === "string" ? saved : suggestedName;
  });
  const [level, setLevel] = useState<Level | null>(() => {
    const saved = readDraft().level;
    return LEVELS.find((l) => l === saved) ?? null;
  });
  const [topics, setTopics] = useState<Topic[]>(() => {
    const saved = readDraft().topics;
    return Array.isArray(saved)
      ? topicsInUse
          .filter((topic) => saved.includes(topic))
          .slice(0, MAX_TOPICS)
      : [];
  });
  const [dailyGoal, setDailyGoal] = useState(learning.dailyGoal);
  const [knownGoal, setKnownGoal] = useState(learning.knownGoal);
  const [busy, setBusy] = useState(false);
  // An error belongs to the step it was raised on.
  const [failure, setFailure] = useState<{
    step: number;
    message: string;
  } | null>(null);

  const ERRORS = {
    invalid_data: t.settings.invalidSettings,
    not_signed_in: t.common.sessionEnded,
    unexpected: t.common.unexpected,
  };
  const nameValid = usernameSchema.safeParse(username).success;
  // Skipping the profile needs a usable nickname from the account.
  const suggestionValid = usernameSchema.safeParse(suggestedName).success;
  const dailyValid =
    Number.isInteger(dailyGoal) && dailyGoal >= 1 && dailyGoal <= maxGoal;
  const knownValid =
    Number.isInteger(knownGoal) &&
    knownGoal >= 1 &&
    knownGoal <= MAX_DAILY_GOAL;

  // The step lives in the URL (?step=2), so reload and the browser's Back work.
  // Only the nickname is required before moving on.
  const reachable = nameValid ? STEPS : 1;
  const step = Math.min(
    Math.max(Number(params.get("step")) || 1, 1),
    reachable,
  );

  useEffect(() => {
    sessionStorage.setItem(
      DRAFT_KEY,
      JSON.stringify({ username, level, topics }),
    );
  }, [username, level, topics]);

  // Move focus to the new step's heading so keyboard and screen-reader users follow along.
  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    headingRef.current?.focus();
  }, [step]);

  const go = (next: number) =>
    window.history.pushState(null, "", `?step=${next}`);
  const error = failure?.step === step ? failure.message : null;
  const setError = (message: string | null, at = step) =>
    setFailure(message === null ? null : { step: at, message });

  async function handleContinue(event: React.SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setError(null);

    if (step === 1) {
      if (!nameValid) return setError(t.profile.invalidUsername);
      return go(2);
    }
    if (step === 2) {
      if (level === null) return setError(w.pickLevel);
      return go(3);
    }
    if (step === 3) return go(4);
    if (step === 4) {
      if (!dailyValid)
        return setError(fill(t.settings.invalidCustomGoal, { max: maxGoal }));
      if (!knownValid)
        return setError(
          fill(t.settings.invalidCustomGoal, { max: MAX_DAILY_GOAL }),
        );
      setBusy(true);
      try {
        const result = await updateLearningSettingsAction({
          translationLanguage: learning.translationLanguage,
          dailyGoal,
          knownGoal,
        });
        if (result.success) go(5);
        else setError(ERRORS[result.error]);
      } catch {
        setError(ERRORS.unexpected);
      }
      return setBusy(false);
    }

    // Step 5: saving the nickname completes setup.
    setBusy(true);
    try {
      const result = await updateProfileAction({ username, isPublic: false });
      if (result.success) {
        // The chosen level is kept on the profile (Settings can change it); a skipped step keeps any earlier one.
        // Best effort: setup is done either way, and the learner can set it in Settings.
        if (level !== null) await updateEnglishLevelAction(level === "unsure" ? null : level).catch(() => undefined);
        sessionStorage.removeItem(DRAFT_KEY);
        // A chosen level or topics open New Words already filtered, once: they are
        // ordinary URL filters there, so the learner can change or clear them.
        const filter = [
          level && level !== "unsure" ? `level=${level}` : "",
          topics.length ? `topics=${topics.join(",")}` : "",
        ].filter(Boolean);
        router.replace(
          filter.length ? `/learn/new-words?${filter.join("&")}` : "/dashboard",
        );
        return; // stay busy while the dashboard loads
      }
      if (result.error === "taken" || result.error === "invalid_data") {
        setError(
          result.error === "taken"
            ? t.profile.taken
            : t.profile.invalidUsername,
          1,
        );
        go(1);
      } else {
        setError(ERRORS[result.error]);
      }
    } catch {
      setError(ERRORS.unexpected);
    }
    setBusy(false);
  }

  // "Skip for now" leaves the preference unset (goals keep their saved values).
  function skip() {
    if (busy) return;
    // Profile: keep the language and fall back to the nickname from the account.
    if (step === 1) setUsername(suggestedName);
    if (step === 2) setLevel(null);
    if (step === 3) setTopics([]);
    if (step === 4) {
      setDailyGoal(learning.dailyGoal);
      setKnownGoal(learning.knownGoal);
    }
    go(step + 1);
  }

  const titles = [
    w.title,
    w.levelTitle,
    w.topicsTitle,
    w.goalsTitle,
    w.readyTitle,
  ];
  const leads = [w.lead, w.levelLead, w.topicsLead, w.goalsLead, w.readyLead];
  const levelLabel =
    level === null
      ? w.notSet
      : level === "unsure"
        ? w.unsure
        : `${level} · ${w.levels[level]}`;

  return (
    <section
      aria-labelledby="welcome-title"
      className="w-full max-w-xl border-[3px] border-line bg-raised p-6 shadow-brutal sm:p-8"
    >
      <ol
        className="flex gap-2"
        aria-label={fill(w.stepOf, { n: step, total: STEPS })}
      >
        {titles.map((title, i) => (
          <li
            key={title}
            aria-current={i + 1 === step ? "step" : undefined}
            className={`h-3 flex-1 border-[3px] border-line transition-colors duration-300 motion-reduce:transition-none ${i < step ? (TONES[i] ?? "bg-primary") : "bg-surface"}`}
          >
            <span className="sr-only">{title}</span>
          </li>
        ))}
      </ol>
      <p className="mt-3 text-xs font-black text-muted uppercase">
        {fill(w.stepOf, { n: step, total: 4 })}
      </p>

      <form
        key={step}
        onSubmit={handleContinue}
        noValidate
        className="rise mt-2"
      >
        <h1
          id="welcome-title"
          ref={headingRef}
          tabIndex={-1}
          className="text-3xl font-black tracking-tight uppercase outline-none sm:text-4xl"
        >
          {titles[step - 1]}
          <span className="text-primary">{step === STEPS ? "!" : "."}</span>
        </h1>
        <p className="mt-3 font-semibold text-pretty text-muted">
          {leads[step - 1]}
        </p>

        <div className="mt-6 space-y-7">
          {step === 1 && (
            <>
              <div>
                <Label htmlFor="username">{t.profile.username}</Label>
                <div className="flex items-stretch">
                  <span
                    aria-hidden="true"
                    className="flex items-center border-[3px] border-r-0 border-line bg-canvas px-3 font-black text-muted"
                  >
                    @
                  </span>
                  <Input
                    id="username"
                    autoFocus
                    autoComplete="off"
                    autoCapitalize="none"
                    spellCheck={false}
                    maxLength={20}
                    value={username}
                    onChange={(event) => {
                      setUsername(event.target.value);
                      setError(null);
                    }}
                    aria-invalid={error ? true : undefined}
                    aria-describedby="username-hint"
                  />
                </div>
                <p
                  id="username-hint"
                  className="mt-1 text-xs font-semibold text-muted"
                >
                  {t.profile.usernameHint}
                </p>
              </div>
              <ChoiceGroup<Locale>
                name="interface-language"
                legend={t.settings.interfaceLanguage}
                description={t.settings.interfaceLanguageDescription}
                columns="grid-cols-2"
                value={locale}
                onChange={(value) => {
                  rememberLocale(value);
                  // Server Components read the cookie: re-render them in the new language.
                  router.refresh();
                }}
                choices={LOCALES.map((value) => ({
                  value,
                  label: LOCALE_NAMES[value],
                  hint: value.toUpperCase(),
                  lang: value,
                }))}
              />
            </>
          )}

          {step === 2 && (
            <ChoiceGroup<Level>
              name="english-level"
              legend={w.level}
              description={w.levelNote}
              columns="grid-cols-2 sm:grid-cols-3"
              value={level ?? ("" as Level)}
              onChange={(value) => {
                setLevel(value);
                setError(null);
              }}
              choices={LEVELS.map((value) =>
                value === "unsure"
                  ? { value, label: w.unsure, hint: w.unsureHint }
                  : { value, label: value, hint: w.levels[value] },
              )}
            />
          )}

          {step === 3 && (
            <fieldset aria-describedby="topics-count">
              <legend className="font-black uppercase">{w.topicsLabel}</legend>
              <p
                id="topics-count"
                aria-live="polite"
                className="mt-1 text-sm font-semibold text-muted"
              >
                {fill(w.topicsCount, { n: topics.length, max: MAX_TOPICS })}
              </p>
              <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3">
                {topicsInUse.map((topic) => {
                  const checked = topics.includes(topic);
                  const full = !checked && topics.length >= MAX_TOPICS;
                  return (
                    <label
                      key={topic}
                      className={`group relative block ${full ? "cursor-not-allowed opacity-50" : "cursor-pointer"}`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        disabled={full}
                        onChange={() =>
                          setTopics(
                            checked
                              ? topics.filter((x) => x !== topic)
                              : [...topics, topic],
                          )
                        }
                        className="peer sr-only"
                      />
                      <span
                        className="
                          flex min-h-12 items-center border-[3px] border-line bg-raised px-3 py-2 font-black text-fg
                          shadow-brutal-sm transition-[transform,box-shadow,background-color] duration-150
                          group-hover:-translate-y-0.5 group-hover:shadow-brutal-md
                          peer-checked:bg-box-2 peer-checked:text-on-box peer-checked:shadow-brutal-md
                          peer-focus-visible:outline-[3px] peer-focus-visible:outline-offset-[3px] peer-focus-visible:outline-fg
                          motion-reduce:transition-none
                        "
                      >
                        {t.topics[topic]}
                      </span>
                    </label>
                  );
                })}
              </div>
            </fieldset>
          )}

          {step === 4 && (
            <>
              <GoalPicker
                name="daily-goal"
                legend={t.dashboard.newWordsTodayLabel}
                description={t.settings.dailyGoalDescription}
                value={dailyGoal}
                onChange={setDailyGoal}
                options={goalOptions}
                max={maxGoal}
                locale={locale}
                t={t}
              />
              <GoalPicker
                name="known-goal"
                legend={t.dashboard.knownTodayLabel}
                description={t.settings.knownGoalDescription}
                value={knownGoal}
                onChange={setKnownGoal}
                options={goalOptions}
                max={MAX_DAILY_GOAL}
                locale={locale}
                t={t}
              />
            </>
          )}

          {step === STEPS && (
            <dl className="grid gap-3 sm:grid-cols-2">
              {[
                [t.profile.username, `@${usernameSchema.parse(username)}`],
                [t.settings.interfaceLanguage, LOCALE_NAMES[locale]],
                [w.level, levelLabel],
                [
                  w.topicsLabel,
                  topics.length
                    ? topics.map((topic) => t.topics[topic]).join(", ")
                    : w.notSet,
                ],
                [
                  t.dashboard.newWordsTodayLabel,
                  plural(locale, dailyGoal, t.common.words),
                ],
                [
                  t.dashboard.knownTodayLabel,
                  plural(locale, knownGoal, t.common.words),
                ],
              ].map(([label, value], i) => (
                <div
                  key={label}
                  className={`stamp border-[3px] border-line p-4 text-on-box shadow-brutal-sm ${TONES[i % TONES.length]} ${i === 0 ? "sm:col-span-2" : ""}`}
                  style={{ "--i": i } as React.CSSProperties}
                >
                  <dt className="text-xs font-black uppercase opacity-80">
                    {label}
                  </dt>
                  <dd className="mt-1 text-xl font-black break-words">
                    {value}
                  </dd>
                </div>
              ))}
            </dl>
          )}
        </div>

        <p role="alert" className="mt-4 min-h-5 text-sm font-bold text-mark">
          {error}
        </p>

        <div className="mt-4 flex flex-col-reverse gap-3 sm:flex-row sm:justify-between">
          {step > 1 ? (
            <Button
              type="button"
              variant="secondary"
              onClick={() => go(step - 1)}
              disabled={busy}
            >
              {w.back}
            </Button>
          ) : (
            <span />
          )}
          <div className="flex flex-col-reverse gap-3 sm:flex-row sm:items-center">
            {step < STEPS && (step > 1 || suggestionValid) && (
              <button
                type="button"
                onClick={skip}
                disabled={busy}
                className="min-h-11 cursor-pointer px-3 text-sm font-black uppercase underline decoration-[3px] underline-offset-4 hover:text-primary disabled:cursor-not-allowed disabled:opacity-50"
              >
                {w.skip}
              </button>
            )}
            <Button
              type="submit"
              size={step === STEPS ? "lg" : "md"}
              aria-disabled={busy}
            >
              {busy ? w.saving : step === STEPS ? w.start : w.cta}
            </Button>
          </div>
        </div>
      </form>
    </section>
  );
}

// The admin's goal options plus a custom number, as in Settings.
function GoalPicker({
  name,
  legend,
  description,
  value,
  onChange,
  options,
  max,
  locale,
  t,
}: {
  name: string;
  legend: string;
  description: string;
  value: number;
  onChange: (value: number) => void;
  options: number[];
  max: number;
  locale: Locale;
  t: Dictionary;
}) {
  const [custom, setCustom] = useState(!options.includes(value));
  const [text, setText] = useState(custom ? String(value) : "");

  return (
    <div>
      <ChoiceGroup<number | "custom">
        name={name}
        legend={legend}
        description={description}
        columns="grid-cols-2 sm:grid-cols-4"
        value={custom ? "custom" : value}
        onChange={(next) => {
          setCustom(next === "custom");
          onChange(next === "custom" ? Number(text) : next);
        }}
        choices={[
          ...options.map((option) => ({
            value: option,
            label: plural(locale, option, t.common.words),
          })),
          {
            value: "custom" as const,
            label: t.settings.customGoal,
            hint: fill(t.settings.customGoalHint, { max }),
          },
        ]}
      />
      {custom && (
        <div className="mt-4 max-w-48">
          <Label htmlFor={`${name}-custom`}>{t.settings.customGoalLabel}</Label>
          <Input
            id={`${name}-custom`}
            type="number"
            inputMode="numeric"
            min={1}
            max={max}
            step={1}
            autoFocus
            value={text}
            onChange={(event) => {
              setText(event.target.value);
              onChange(Number(event.target.value));
            }}
            aria-invalid={
              text !== "" &&
              !(Number.isInteger(value) && value >= 1 && value <= max)
                ? true
                : undefined
            }
            aria-describedby={`${name}-custom-hint`}
          />
          <p
            id={`${name}-custom-hint`}
            className="mt-1 text-xs font-semibold text-muted"
          >
            {fill(t.settings.invalidCustomGoal, { max })}
          </p>
        </div>
      )}
    </div>
  );
}
