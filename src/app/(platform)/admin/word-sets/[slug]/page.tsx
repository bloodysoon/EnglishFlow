import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { PublishToggle } from "@/components/admin/publish-toggle";
import { WordEditor } from "@/components/admin/word-editor";
import { PageTitle } from "@/components/ui/page-title";
import { getAdmin } from "@/features/admin/server";
import { getWordSet, summarizeWordSet } from "@/features/admin/word-sets";

export const metadata: Metadata = { title: "Edit word set" };

export default async function AdminWordSetPage({ params }: PageProps<"/admin/word-sets/[slug]">) {
  const admin = await getAdmin();
  if (!admin) notFound();

  const { slug } = await params;
  const set = await getWordSet(admin.supabase, slug);
  if (!set) notFound();

  const summary = summarizeWordSet(set.words);

  return (
    <div className="space-y-6">
      <PageTitle parent={{ href: "/admin/word-sets", label: "Word sets" }} as="h2">{set.title}</PageTitle>

      <div className="flex flex-wrap items-start justify-between gap-4 border-[3px] border-line bg-surface p-5 shadow-brutal">
        <div>
          <p className="font-semibold text-muted">
            {set.slug}
            {set.level && ` · ${set.level}`} · {summary.words} words · RU {summary.reviewed.ru}/{summary.words} reviewed · RO{" "}
            {summary.reviewed.ro}/{summary.words} reviewed
          </p>
        </div>
        <PublishToggle setId={set.id} title={set.title} published={set.published} />
      </div>

      <ul className="space-y-5">
        {set.words.map((word) => (
          <li key={word.id}>
            <WordEditor word={word} />
          </li>
        ))}
      </ul>
    </div>
  );
}
