"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { Check, Clock, Layers, User, X } from "lucide-react";

import { DuelInviteActions } from "@/components/duels/duel-launcher";
import { DuelStateArt } from "@/components/duels/duel-art";
import { avatarTone, paperLight } from "@/components/duels/paper";
import { buttonClasses } from "@/components/ui/button";
import {
  DUEL_ROUNDS,
  LEAGUE_LEVELS,
  ROUND_SECONDS,
  duelPhase,
  duelStateSchema,
  secondsLeft,
  theyAnswered,
  type DuelRound,
  type DuelState,
} from "@/features/duels/duels";
import { fill } from "@/features/i18n/locales";
import type { PlatformDictionary } from "@/features/i18n/platform";
import type { AccentId } from "@/features/rewards/levels";
import { createClient } from "@/lib/supabase/client";

type Labels = PlatformDictionary["duels"];

// The match screen. The database runs the duel (duel_state / duel_answer);
// this only shows it. Realtime pings on every change of the duel row, and a
// light poll covers a dropped connection and closes rounds after a deadline.
type Times = { created: string | null; finished: string | null; locale: string };

export function DuelMatch({
  initial,
  t,
  common,
  accent,
  times,
}: {
  initial: DuelState;
  t: Labels;
  common: PlatformDictionary["common"];
  accent: AccentId;
  times: Times;
}) {
  const supabase = useMemo(() => createClient(), []);
  const id = initial.id;
  const [state, setState] = useState(initial);
  // Server clock minus browser clock, so every player sees the same timer.
  const [offset, setOffset] = useState(0);
  const [now, setNow] = useState(() => Date.now());
  const [pick, setPick] = useState<{ round: number; choice: number } | null>(null);
  const lastFetch = useRef(0);

  const refresh = useCallback(async () => {
    lastFetch.current = Date.now();
    const sent = Date.now();
    const { data, error } = await supabase.rpc("duel_state", { p_duel: id });
    const parsed = duelStateSchema.safeParse(data);
    if (error || !parsed.success) return;
    setOffset(Date.parse(parsed.data.now) - (sent + Date.now()) / 2);
    setState(parsed.data);
  }, [supabase, id]);

  useEffect(() => {
    // First fetch once subscribed, so no change slips in between.
    const channel = supabase
      .channel(`duel:${id}`)
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "duels", filter: `id=eq.${id}` }, () => refresh())
      .subscribe((status) => {
        if (status === "SUBSCRIBED") refresh();
      });
    return () => {
      supabase.removeChannel(channel);
    };
  }, [supabase, id, refresh]);

  const open = state.status === "invited" || state.status === "active";
  const serverNow = now + offset;
  const phase = duelPhase(state, serverNow);

  // Tick for the timer, and ask again when the screen needs the next step.
  useEffect(() => {
    if (!open) return;
    const timer = setInterval(() => {
      const clientNow = Date.now();
      setNow(clientNow);
      const at = clientNow + offset;
      const since = clientNow - lastFetch.current;
      const needQuestion = state.status === "active" && !state.question && state.starts_at && at >= Date.parse(state.starts_at);
      const pastDeadline = state.status === "active" && state.ends_at && at > Date.parse(state.ends_at) + 500;
      if (((needQuestion || pastDeadline) && since > 700) || since > 3000) refresh();
    }, 100);
    return () => clearInterval(timer);
  }, [open, offset, state, refresh]);

  const myChoice = state.my_choice ?? (pick?.round === state.round ? pick.choice : null);
  const left = secondsLeft(state, serverNow);
  const canAnswer = phase === "question" && !!state.question && myChoice === null && left > 0;

  const answer = useCallback(
    async (choice: number) => {
      if (!canAnswer) return;
      setPick({ round: state.round, choice });
      await supabase.rpc("duel_answer", { p_duel: id, p_round: state.round, p_choice: choice });
      refresh();
    },
    [canAnswer, state.round, supabase, id, refresh],
  );

  useEffect(() => {
    if (!canAnswer) return;
    const onKey = (e: KeyboardEvent) => {
      const n = Number(e.key);
      if (n >= 1 && n <= 4 && !e.altKey && !e.ctrlKey && !e.metaKey) answer(n - 1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [canAnswer, answer]);

  const them = state.them.username ?? "?";
  const me = state.me.username ?? "?";
  const last = state.rounds.at(-1);

  if (phase === "waiting" || phase === "closed") {
    const paper = paperLight(accent);
    const closed = phase === "closed";
    const status = state.status === "declined" || state.status === "cancelled" ? state.status : "expired";
    const title = closed ? fill(t.closed[status], { name: them }) : state.is_challenger ? fill(t.waitingFor, { name: them }) : fill(t.invitedYou, { name: them });
    const when = (iso: string) => new Intl.DateTimeFormat(times.locale, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).format(new Date(iso));
    // The info row: who, which league, and when (sent; or when it ended, if the database set that).
    const info = [
      { icon: User, label: t.friend, value: `@${them}` },
      { icon: Layers, label: t.league, value: `${t.leagues[state.league]} · ${LEAGUE_LEVELS[state.league]}` },
      ...(closed && times.finished
        ? [{ icon: Clock, label: t.status[status], value: when(times.finished) }]
        : times.created
          ? [{ icon: Clock, label: t.invitedAt, value: when(times.created) }]
          : []),
    ];
    return (
      <div className="space-y-6">
        {/* The state: honey while the invite is open, coral once it's closed. One action at most
            (Cancel, or Accept / Decline); the header's back link leads to Duels. */}
        <section
          style={paper}
          aria-labelledby="duel-state"
          className={`grid items-center gap-6 border-[3px] border-line p-6 shadow-brutal-lg sm:p-8 md:grid-cols-[minmax(0,1fr)_auto] ${closed ? "bg-box-1" : "bg-box-2"}`}
        >
          <div className="min-w-0 space-y-4">
            <span className="inline-block border-[3px] border-line bg-box-2 px-3 py-1 text-sm font-black uppercase shadow-brutal-sm">
              {t.leagues[state.league]} · {LEAGUE_LEVELS[state.league]}
            </span>
            <h2 id="duel-state" aria-live="polite" className="font-display text-3xl leading-tight font-black break-words uppercase sm:text-4xl">
              {title}
            </h2>
            <p className="max-w-xl font-semibold">{closed ? t.closedHint : t.newHint}</p>
            {!closed && (
              <div className="pt-2">
                <DuelInviteActions duelId={id} mine={state.is_challenger} t={t} common={common} onDone={refresh} prominent />
              </div>
            )}
          </div>
          <DuelStateArt kind={closed ? "closed" : "waiting"} initial={(state.is_challenger ? me : them).slice(0, 1).toUpperCase()} className="hidden h-40 w-48 justify-self-center sm:block" />
        </section>

        <dl style={paper} className="grid border-[3px] border-line bg-surface shadow-brutal sm:grid-cols-3">
          {info.map(({ icon: Icon, label, value }, i) => (
            <div key={label} className={`flex items-center gap-4 px-5 py-4 ${i ? "border-t-[3px] border-line/15 sm:border-t-0 sm:border-l-[3px]" : ""}`}>
              <Icon className="h-7 w-7 shrink-0" strokeWidth={2.25} aria-hidden="true" />
              <div className="min-w-0">
                <dt className="text-sm font-black uppercase">{label}</dt>
                <dd className="truncate font-semibold">{value}</dd>
              </div>
            </div>
          ))}
        </dl>
      </div>
    );
  }

  const scoreboard = (
    <div className="flex items-stretch justify-between gap-3 border-[3px] border-line bg-raised p-3 shadow-brutal-sm sm:p-4">
      <Score name={me} score={state.me.score} />
      <p className="self-center text-center text-sm font-black uppercase text-muted">
        {phase === "finished" ? t.leagues[state.league] : fill(t.round, { n: state.round, total: DUEL_ROUNDS })}
      </p>
      <Score name={them} score={state.them.score} alignEnd />
    </div>
  );

  if (phase === "finished") {
    const outcome = state.winner === "me" ? "win" : state.winner === "them" ? "loss" : "draw";
    const title = outcome === "win" ? t.youWon : outcome === "loss" ? t.youLost : t.draw;
    const paper = paperLight(accent);
    // Honey with sparks for a win, sky for a draw, plain paper for a loss.
    const heroTone = outcome === "win" ? "bg-box-2" : outcome === "draw" ? "bg-box-4" : "bg-raised";
    return (
      <div className="space-y-6 sm:space-y-8">
        {/* The scores the database added up, the league between them. */}
        <div style={paper} className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-3 border-[3px] border-line bg-surface px-4 py-3 shadow-brutal sm:px-8 sm:py-4">
          <BigScore name={me} score={state.me.score} />
          <div className="flex items-center gap-3 sm:gap-10">
            <span aria-hidden="true" className="hidden h-12 w-[3px] bg-line sm:block" />
            <span className="bg-box-3 px-2 py-1 text-xs font-black uppercase text-on-box-3 sm:px-4 sm:text-base">{t.leagues[state.league]}</span>
            <span aria-hidden="true" className="hidden h-12 w-[3px] bg-line sm:block" />
          </div>
          <BigScore name={them} score={state.them.score} alignEnd />
        </div>

        {/* The outcome, the one action (Rematch; the header leads back to Duels), both players. */}
        <section style={paper} aria-labelledby="duel-outcome" className={`relative grid items-center gap-6 overflow-hidden border-[3px] border-line p-6 shadow-brutal-lg sm:p-8 md:grid-cols-[minmax(0,1fr)_auto] ${heroTone}`}>
          <div className="space-y-6">
            <h2 id="duel-outcome" className="flex items-start gap-2 font-display text-5xl leading-none font-black uppercase sm:text-7xl">
              <span>{title}</span>
              {outcome === "win" && (
                <svg aria-hidden="true" viewBox="0 0 24 24" className="h-8 w-8 shrink-0 sm:h-12 sm:w-12" fill="none" stroke="currentColor" strokeWidth={3} strokeLinecap="round">
                  <path d="M5 9 9 3M8 13l9-6M10 19h9" />
                </svg>
              )}
            </h2>
            <Link href={`/duels?friend=${encodeURIComponent(them)}&league=${state.league}`} className={`${buttonClasses({ size: "lg" })} w-full sm:w-auto sm:min-w-56`}>
              {t.rematch}
            </Link>
          </div>
          <Players me={me} them={them} winner={state.winner} />
        </section>

        <section aria-labelledby="duel-words" className="space-y-4">
          <h2 id="duel-words" className="flex items-start gap-2 text-3xl font-black uppercase sm:text-4xl">
            <span>{t.words}</span>
            <svg aria-hidden="true" viewBox="0 0 24 24" className="h-7 w-7 shrink-0" fill="none" strokeWidth={3} strokeLinecap="round">
              <path d="M5 9 9 3M8 13l9-6M10 19h9" className="stroke-box-4" />
            </svg>
          </h2>
          <ol className="space-y-3">
            {state.rounds.map((r) => (
              <li
                key={r.round}
                style={paper}
                className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-4 gap-y-2 border-[3px] border-line bg-surface px-4 py-3 shadow-brutal-sm lg:grid-cols-[auto_minmax(0,1fr)_auto]"
              >
                {/* Round 10 counts double: its number sits on honey. */}
                <span className={`flex h-10 w-10 shrink-0 items-center justify-center border-[3px] border-line font-black ${r.round === DUEL_ROUNDS ? "bg-box-2" : "bg-raised"}`}>{r.round}</span>
                <span className="min-w-0">
                  <span className="block text-lg font-black break-words sm:text-xl" lang="en">
                    {r.options[r.correct]}
                  </span>
                  <span className="block text-sm font-semibold text-muted break-words">{r.prompt}</span>
                </span>
                {/* Wide: fixed columns, so every row's chips line up; narrow: they wrap under the word. */}
                <span className="col-span-2 flex flex-wrap items-center gap-x-3 gap-y-2 text-sm font-black lg:col-span-1 lg:grid lg:grid-cols-[auto_9rem_3px_auto_9rem]">
                  {/* Each player's name and chip stay together when wrapping; wide, they become grid cells. */}
                  <span className="inline-flex items-center gap-2 lg:contents">
                    <span className="lg:text-right">@{me}:</span>
                    <span>
                      <Outcome round={r} mine t={t} />
                    </span>
                  </span>
                  <span aria-hidden="true" className="hidden h-7 w-[3px] bg-line sm:block" />
                  <span className="inline-flex items-center gap-2 lg:contents">
                    <span className="lg:text-right">@{them}:</span>
                    <span>
                      <Outcome round={r} mine={false} t={t} />
                    </span>
                  </span>
                </span>
              </li>
            ))}
          </ol>
        </section>
      </div>
    );
  }

  // Active: a countdown (with the last round's answer) or the question.
  return (
    <div className="max-w-2xl space-y-6">
      {scoreboard}

      {phase === "countdown" ? (
        <Panel>
          <div aria-live="polite">
            {last ? (
              <>
                <p className="text-sm font-black uppercase text-muted">{last.prompt}</p>
                <p className="mt-2 font-display text-3xl font-black break-words" lang="en">
                  {fill(t.answerWas, { word: last.options[last.correct] })}
                </p>
                <div className="mt-4 flex flex-wrap gap-x-6 gap-y-1 font-black">
                  <span>
                    @{me}: <Outcome round={last} mine t={t} />
                  </span>
                  <span>
                    @{them}: <Outcome round={last} mine={false} t={t} />
                  </span>
                </div>
              </>
            ) : (
              <p className="font-display text-3xl font-black">{t.getReady}</p>
            )}
            {state.round === DUEL_ROUNDS && <p className="mt-4 font-black text-primary">{t.lastRound}</p>}
          </div>
        </Panel>
      ) : (
        <Panel>
          <div
            role="progressbar"
            aria-label={t.timeLeft}
            aria-valuemin={0}
            aria-valuemax={ROUND_SECONDS}
            aria-valuenow={Math.ceil(left)}
            className="h-4 overflow-hidden border-[3px] border-line bg-surface"
          >
            <div className={`h-full ${left < 2 ? "bg-mark" : "bg-primary"}`} style={{ width: `${(left / ROUND_SECONDS) * 100}%` }} />
          </div>
          <p className="mt-5 text-sm font-black uppercase text-muted">{t.pick}</p>
          <p className="mt-1 font-display text-3xl font-black break-words sm:text-4xl">{state.question?.prompt ?? "…"}</p>

          <div className="mt-6 grid gap-3 sm:grid-cols-2">
            {state.question?.options.map((option, i) => (
              <button
                key={i}
                type="button"
                lang="en"
                aria-disabled={!canAnswer || undefined}
                aria-pressed={myChoice === i}
                onClick={() => answer(i)}
                className={`flex min-h-14 items-center gap-3 border-[3px] border-line px-4 py-3 text-left text-lg font-black shadow-brutal-sm transition-transform focus-visible:outline-[3px] focus-visible:outline-offset-[3px] focus-visible:outline-fg motion-reduce:transition-none ${
                  myChoice === i ? "bg-chip text-on-box" : "bg-raised"
                } ${canAnswer ? "hover:-translate-y-0.5 active:translate-y-0.5" : "cursor-default opacity-80"}`}
              >
                <span aria-hidden="true" className="w-6 shrink-0 border-[2px] border-line text-center text-sm">
                  {i + 1}
                </span>
                <span className="min-w-0 break-words">{option}</span>
              </button>
            ))}
          </div>

          <p className="mt-5 min-h-6 font-semibold text-muted" aria-live="polite">
            {myChoice !== null ? fill(t.waitingAnswer, { name: them }) : theyAnswered(state) ? fill(t.theyAnswered, { name: them }) : t.keys}
          </p>
        </Panel>
      )}
    </div>
  );
}

function Panel({ children }: { children: React.ReactNode }) {
  return <section className="max-w-2xl border-[3px] border-line bg-raised p-5 shadow-brutal sm:p-8">{children}</section>;
}

function Score({ name, score, alignEnd = false }: { name: string; score: number; alignEnd?: boolean }) {
  return (
    <div className={`min-w-0 ${alignEnd ? "text-right" : ""}`}>
      <p className="truncate text-sm font-black">@{name}</p>
      <p className="font-display text-3xl font-black tabular-nums">{score}</p>
    </div>
  );
}

// One player in a closed round: a mint "✓ Right! +n" chip, a coral "✗ Wrong" chip, or "No answer".
function Outcome({ round, mine, t }: { round: DuelRound; mine: boolean; t: Labels }) {
  const choice = mine ? round.my_choice : round.their_choice;
  const points = mine ? round.my_points : round.their_points;
  if (choice === null) return <span className="border-[2px] border-dashed border-line/50 px-2 py-0.5 text-muted">{t.noAnswer}</span>;
  return choice === round.correct ? (
    <span className="inline-flex items-center gap-1 bg-box-3 px-2 py-0.5 text-on-box-3 tabular-nums">
      <Check className="h-4 w-4" strokeWidth={3} aria-hidden="true" />
      {fill(t.right, { n: points })}
    </span>
  ) : (
    <span className="inline-flex items-center gap-1 bg-box-1 px-2 py-0.5 text-on-box">
      <X className="h-4 w-4" strokeWidth={3} aria-hidden="true" />
      {t.wrong}
    </span>
  );
}

// A name over a big score, for the result's scoreboard.
function BigScore({ name, score, alignEnd = false }: { name: string; score: number; alignEnd?: boolean }) {
  return (
    <div className={`min-w-0 ${alignEnd ? "text-right" : ""}`}>
      <p className="truncate text-sm font-black sm:text-lg">@{name}</p>
      <p className="font-display text-4xl leading-none font-black tabular-nums sm:text-6xl">{score}</p>
    </div>
  );
}

// Both players as tilted cards (their initial, as on the Duels list), a crown on the winner's
// and a sky burst behind them for a win. A draw crowns no one.
function Players({ me, them, winner }: { me: string; them: string; winner: DuelState["winner"] }) {
  const card = (name: string, crowned: boolean, tilt: string) => (
    <div className={`relative flex h-32 w-28 flex-col items-center justify-center gap-2 border-[3px] border-line bg-raised shadow-brutal sm:h-36 sm:w-32 ${tilt}`}>
      {crowned && (
        <svg aria-hidden="true" viewBox="0 0 24 16" className="absolute -top-7 left-1/2 h-8 w-12 -translate-x-1/2" strokeLinejoin="round">
          <path d="M2 14 4 3l5 5 3-7 3 7 5-5 2 11Z" className="fill-box-2 stroke-line" strokeWidth={2} />
        </svg>
      )}
      <span aria-hidden="true" className={`flex h-14 w-14 items-center justify-center border-[3px] border-line text-3xl font-black text-on-box ${avatarTone(name)}`}>
        {name.slice(0, 1).toUpperCase()}
      </span>
      <span className="max-w-full truncate px-2 text-sm font-black">@{name}</span>
    </div>
  );
  return (
    <div className="relative flex items-center justify-center gap-4 justify-self-center px-4 py-6">
      {winner === "me" && (
        <svg aria-hidden="true" viewBox="0 0 100 100" className="absolute -inset-10 m-auto h-[calc(100%+5rem)] w-[calc(100%+5rem)]">
          <path d="M50 2 58 30 88 12 72 40 98 50 72 60 88 88 58 70 50 98 42 70 12 88 28 60 2 50 28 40 12 12 42 30Z" className="fill-box-4" />
        </svg>
      )}
      <div className="relative">{card(me, winner === "me", "-rotate-6")}</div>
      <div className="relative">{card(them, winner === "them", "rotate-6")}</div>
    </div>
  );
}
