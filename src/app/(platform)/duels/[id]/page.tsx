import type { Metadata } from "next";
import { cookies } from "next/headers";
import { notFound, redirect } from "next/navigation";

import { DuelMatch } from "@/components/duels/duel-match";
import { PageTitle } from "@/components/ui/page-title";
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
      <PageTitle parent={{ href: "/duels", label: t.duels.title }}>
        {state.data.status === "finished" ? t.duels.resultTitle : t.friends.duel}
      </PageTitle>
      <DuelMatch initial={state.data} t={t.duels} common={t.common} accent={parseAccent(cookieStore.get(ACCENT_COOKIE)?.value)}
        times={{ created: times?.created_at ?? null, finished: times?.finished_at ?? null, locale: dateLocale(locale) }}
      />
    </div>
  );
}
