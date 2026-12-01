import type { Metadata } from "next";
import { cookies } from "next/headers";
import { notFound, redirect } from "next/navigation";

import { DuelMatch } from "@/components/duels/duel-match";
import { BackLink } from "@/components/learn/back-link";
import { duelIdSchema, duelStateSchema } from "@/features/duels/duels";
import { dateLocale, getPlatformI18n } from "@/features/i18n/platform";
import { ACCENT_COOKIE, parseAccent } from "@/features/rewards/levels";
import { createClient } from "@/lib/supabase/server";

type Props = { params: Promise<{ id: string }> };

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getPlatformI18n();
  return { title: t.meta.duels };
}

export default async function DuelPage({ params }: Props) {
  const parsedId = duelIdSchema.safeParse((await params).id);
  if (!parsedId.success) notFound();

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  // duel_state returns null for a duel I am not in.
  const [{ data, error }, { t, locale }, cookieStore, { data: times }] = await Promise.all([
    supabase.rpc("duel_state", { p_duel: parsedId.data }),
    getPlatformI18n(),
    cookies(),
    // When it was sent and (if the database set it) when it ended, for the state pages' info row.
    supabase.from("duels").select("created_at, finished_at").eq("id", parsedId.data).maybeSingle(),
  ]);
  if (error) throw error;
  const state = duelStateSchema.safeParse(data);
  if (!state.success) notFound();

  return (
    <div className="space-y-8">
      {/* The page's one way back to Duels; a finished duel is titled as its result. */}
      {/* One row on every width: the title gives way (smaller on a phone), the back link keeps its size. */}
      <header className="flex items-center justify-between gap-3">
        <h1 className="flex min-w-0 items-start gap-1.5 text-2xl font-black tracking-tight uppercase sm:gap-2 sm:text-5xl">
          <span>
            {state.data.status === "finished" ? t.duels.resultTitle : t.duels.title}
            <span className="text-box-4">.</span>
          </span>
          {state.data.status === "finished" && (
            <svg aria-hidden="true" viewBox="0 0 24 24" className="mt-0.5 h-5 w-5 shrink-0 sm:mt-1 sm:h-9 sm:w-9" fill="none" strokeWidth={3} strokeLinecap="round">
              <path d="M5 9 9 3M8 13l9-6M10 19h9" className="stroke-box-2" />
            </svg>
          )}
        </h1>
        <BackLink href="/duels" label={t.duels.back} />
      </header>
      <DuelMatch initial={state.data} t={t.duels} common={t.common} accent={parseAccent(cookieStore.get(ACCENT_COOKIE)?.value)}
        times={{ created: times?.created_at ?? null, finished: times?.finished_at ?? null, locale: dateLocale(locale) }}
      />
    </div>
  );
}
