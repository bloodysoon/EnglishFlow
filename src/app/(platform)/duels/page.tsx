import type { Metadata } from "next";
import { cookies } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";

import { DuelArt } from "@/components/duels/duel-art";
import { avatarTone, paperLight } from "@/components/duels/paper";
import { DuelInviteActions, DuelLauncher } from "@/components/duels/duel-launcher";
import { buttonClasses } from "@/components/ui/button";
import { riseStyle } from "@/components/ui/rise";
import { LEAGUES, type DuelSummary, type League } from "@/features/duels/duels";
import { getDuels } from "@/features/duels/queries";
import { getFriends } from "@/features/friends/queries";
import { ACCENT_COOKIE, parseAccent } from "@/features/rewards/levels";
import { fill } from "@/features/i18n/locales";
import { dateLocale, getPlatformI18n } from "@/features/i18n/platform";
import { createClient } from "@/lib/supabase/server";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getPlatformI18n();
  return { title: t.meta.duels };
}

type Props = { searchParams: Promise<{ friend?: string; league?: string }> };

export default async function DuelsPage({ searchParams }: Props) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  // ?friend=&league= prefill the form (the match screen's "Rematch").
  const [friends, duels, { locale, t }, query, cookieStore] = await Promise.all([
    getFriends(supabase),
    getDuels(supabase),
    getPlatformI18n(),
    searchParams,
    cookies(),
  ]);
  const paper = paperLight(parseAccent(cookieStore.get(ACCENT_COOKIE)?.value));
  const d = t.duels;
  const myFriends = friends.filter((f) => f.kind === "friend").map((f) => ({ id: f.id, username: f.username }));
  const initialLeague = LEAGUES.find((l) => l === query.league);
  const incoming = duels.filter((x) => x.status === "invited" && !x.is_challenger);
  const history = duels.filter((x) => x.status !== "declined" && !(x.status === "invited" && !x.is_challenger));
  const date = new Intl.DateTimeFormat(dateLocale(locale), { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

  // As on the mobile app: won mint, lost coral, a draw honey; open duels plain.
  const resultTone = (x: DuelSummary) =>
    x.status !== "finished" ? "bg-raised" : x.result === "win" ? "bg-box-3" : x.result === "loss" ? "bg-box-1" : "bg-box-2";
  const label = (x: DuelSummary) =>
    x.result ? d.results[x.result] : x.status === "finished" ? d.results.draw : d.status[x.status];

  return (
    <div className="space-y-10">
      <header className="rise relative flex items-end justify-between gap-6" style={riseStyle(0)}>
        <div className="space-y-2">
          <h1 className="text-4xl font-black tracking-tight uppercase sm:text-6xl">
            {d.title}
            <span className="text-box-4">.</span>
          </h1>
          <p className="max-w-xl font-semibold text-muted">{d.lead}</p>
        </div>
        {/* The duel mark, leaning over the panel's corner on wide screens. */}
        <DuelArt className="hidden h-32 w-40 shrink-0 -mb-12 translate-y-2 md:block lg:mr-10" />
      </header>

      {incoming.length > 0 && (
        <section className="rise space-y-3" style={riseStyle(1)} aria-labelledby="duels-incoming">
          <h2 id="duels-incoming" className="text-xl font-black uppercase">
            {d.incoming}
          </h2>
          <ul className="space-y-3">
            {incoming.map((x) => (
              <li
                key={x.id}
                className="flex flex-wrap items-center justify-between gap-3 border-[3px] border-line bg-box-2 p-3 text-on-box shadow-brutal-sm sm:p-4"
              >
                <p className="min-w-0 font-black break-all">
                  {fill(d.invitedYou, { name: x.them_username ?? "?" })}{" "}
                  <span className="font-semibold">· {d.leagues[x.league]}</span>
                </p>
                <DuelInviteActions duelId={x.id} mine={false} t={d} common={t.common} />
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* New duel: a honey panel (light paper on either theme), the title and art on the left,
          the friend, league and Challenge on the right; stacked on small screens. */}
      <section
        id="new-duel"
        aria-labelledby="new-duel-title"
        className="rise grid gap-6 border-[3px] border-line bg-box-2 p-5 shadow-brutal-lg sm:p-7 lg:grid-cols-[minmax(0,19rem)_minmax(0,1fr)] lg:gap-0"
        style={{ ...paper, ...riseStyle(2) }}
      >
        <div className="flex flex-col gap-3 lg:border-r-[3px] lg:border-line lg:pr-8">
          <h2 id="new-duel-title" className="text-3xl font-black uppercase sm:text-4xl">
            {d.newTitle}
          </h2>
          <p className="font-semibold">{d.newHint}</p>
          <DuelArt className="mt-4 hidden h-36 w-44 self-center lg:block" spark={false} />
        </div>
        <div className="min-w-0 lg:pl-8">
          {myFriends.length > 0 ? (
            <DuelLauncher
              friends={myFriends}
              initialFriend={query.friend}
              initialLeague={initialLeague as League | undefined}
              t={d}
              common={t.common}
            />
          ) : (
            <div className="space-y-4">
              <p className="font-semibold">{d.noFriends}</p>
              <Link href="/friends" className={buttonClasses({ size: "sm" })}>
                {d.findFriends}
              </Link>
            </div>
          )}
        </div>
      </section>

      <section className="rise space-y-3" style={riseStyle(3)} aria-labelledby="duels-history">
        <h2 id="duels-history" className="text-xl font-black uppercase">
          {d.history}
        </h2>
        {history.length === 0 ? (
          <p className="font-semibold text-muted">{d.empty}</p>
        ) : (
          <ul className="space-y-3">
            {history.map((x) => (
              <li key={x.id}>
                <Link
                  href={`/duels/${x.id}`}
                  style={paper}
                  className="flex items-center gap-3 border-[3px] border-line bg-surface p-3 shadow-brutal-sm transition-transform hover:-translate-y-0.5 focus-visible:outline-[3px] focus-visible:outline-offset-[3px] focus-visible:outline-fg motion-reduce:transition-none sm:gap-5 sm:p-4"
                >
                  {/* The opponent's initial (duels carry no profile picture), coloured like the app's avatars. */}
                  <span aria-hidden="true" className={`flex h-11 w-11 shrink-0 items-center justify-center border-[3px] border-line text-xl font-black text-on-box sm:h-14 sm:w-14 sm:text-2xl ${avatarTone(x.them_username)}`}>
                    {(x.them_username ?? "?").slice(0, 1).toUpperCase()}
                  </span>
                  <span aria-hidden="true" className="hidden h-12 w-[3px] shrink-0 bg-line/20 sm:block" />
                  <span className="min-w-0 flex-1">
                    <span className="block text-lg font-black break-all sm:text-xl">{fill(d.vs, { name: x.them_username ?? "?" })}</span>
                    <span className="block text-sm font-semibold text-muted">
                      {d.leagues[x.league]} · {date.format(new Date(x.created_at))}
                    </span>
                  </span>
                  {/* Result and score: stacked on a phone, side by side past a rule from sm up. */}
                  <span className="flex shrink-0 flex-col items-end gap-1 sm:flex-row sm:items-center sm:gap-5">
                    <span className={`border-[3px] border-line px-3 py-1 text-sm font-black uppercase shadow-brutal-sm ${resultTone(x)}`}>{label(x)}</span>
                    {x.status === "finished" && (
                      <>
                        <span aria-hidden="true" className="hidden h-12 w-[3px] bg-line/20 sm:block" />
                        <span className="text-lg font-black whitespace-nowrap tabular-nums sm:min-w-28 sm:text-center sm:text-2xl">
                          {x.my_score} : {x.their_score}
                        </span>
                      </>
                    )}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
