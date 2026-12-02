import type { Metadata } from "next";

import { AddWordForm } from "@/components/learn/add-word-form";
import { PageTitle } from "@/components/ui/page-title";
import { getPlatformI18n } from "@/features/i18n/platform";
import { getLearningSettings } from "@/features/settings/profile";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getPlatformI18n();
  return { title: t.meta.addWord };
}

export default async function AddWordPage() {
  const [{ settings }, { t }] = await Promise.all([getLearningSettings(), getPlatformI18n()]);

  return (
    <div className="space-y-8">
      <header className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <PageTitle parent={{ href: "/learn/new-words", label: t.common.learn }}>{t.addWord.title}</PageTitle>
        </div>
      </header>
      <AddWordForm language={settings.translationLanguage} t={t.addWord} common={t.common} />
    </div>
  );
}
