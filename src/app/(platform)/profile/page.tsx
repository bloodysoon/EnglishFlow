import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Award, BookOpen, Flame, Pencil, SlidersHorizontal, Square, Trophy } from "lucide-react";

import { medalStyles } from "@/components/achievements/medals";
import { badgeNameOf } from "@/components/achievements/badge-text";
import { EquipForm } from "@/components/profile/equip-form";
import { DialogButton, FormDialog } from "@/components/profile/form-dialog";
import { achievementCount, BadgeTiles, Milestones, profileCard, ProfileHero, profileLink, profileTile } from "@/components/profile/profile-card";
import { ProfileForm } from "@/components/profile/profile-form";
import { ShowcasePicker } from "@/components/profile/showcase-picker";
import { buttonClasses } from "@/components/ui/button";
import { ProgressBar } from "@/components/ui/progress-bar";
import { riseStyle } from "@/components/ui/rise";
import { PageTitle } from "@/components/ui/page-title";
import { CATALOG_BADGES } from "@/features/achievements/catalog";
import { fill } from "@/features/i18n/locales";
import { dateLocale, getPlatformI18n } from "@/features/i18n/platform";
import { LEITNER_BOXES } from "@/features/leitner/boxes";
import { SHOWCASE_MAX } from "@/features/profile/profile";
import { getAchievementsAndPublish, getMyProfile } from "@/features/profile/queries";
import { resolveEquipped } from "@/features/rewards/levels";
import { createClient } from "@/lib/supabase/server";

// Choosing a title and frame is hidden for now; set to true to show it again (nothing else changes).
const SHOW_CUSTOMIZE = false;

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getPlatformI18n();
  return { title: t.meta.profile };
}

export default async function ProfilePage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const [profile, { publicStats: stats, overview, equipped }, { locale, t }] = await Promise.all([
    getMyProfile(supabase, user.id),
    getAchievementsAndPublish(supabase, user.id),
    getPlatformI18n(),
  ]);
  const p = t.profile;
  const a = t.achievements;
  const inv = t.inventory;
  const n = (v: number) => v.toLocaleString(dateLocale(locale));
  const { level } = overview;
  const { title, frame } = resolveEquipped(equipped, level.level);
  const frameName = frame ? a.medals[frame] : inv.frameNone;
  const wordsLearning = LEITNER_BOXES.filter(({ box }) => box < LEITNER_BOXES.length).reduce(
    (sum, { box }) => sum + (overview.perBox[box] ?? 0),
    0,
  );
  const numbers = [
    { Icon: Flame, value: overview.streak, label: t.friends.statStreak },
    { Icon: Trophy, value: achievementCount(stats), label: t.friends.statAchievements },
    { Icon: BookOpen, value: wordsLearning, label: p.wordsLearning },
  ];
  const dot = <span className="text-primary">.</span>;

  return (
    <div className="space-y-6">
      <header className="rise" style={riseStyle(0)}>
        <PageTitle>{p.title}</PageTitle>
      </header>

      {/* Identity: avatar, name, title, level and the main numbers */}
      <div className="rise" style={riseStyle(1)}>
        <ProfileHero
          username={profile.username}
          frame={frame}
          title={title}
          numbers={numbers}
          locale={locale}
          t={t}
          actions={
            <DialogButton dialogId="edit-profile" className={buttonClasses({ variant: "secondary", size: "sm" })}>
              <Pencil className="h-4 w-4" strokeWidth={2.5} aria-hidden="true" />
              {p.editProfile}
            </DialogButton>
          }
        >
          <p className="flex flex-wrap items-baseline justify-between gap-x-3">
            <span className="text-lg font-black uppercase">{fill(t.dashboard.level, { level: level.level })}</span>
            <span className="text-sm font-bold text-muted tabular-nums">
              {n(level.xpIntoLevel)} / {n(level.xpForNextLevel)} XP
            </span>
          </p>
          <ProgressBar
            label={t.dashboard.nextLevelProgress}
            value={level.xpIntoLevel}
            max={level.xpForNextLevel}
            tone="bg-primary"
            className="mt-2 h-6 border-[3px]"
          />
        </ProfileHero>
      </div>

      <div className={`grid gap-6 ${SHOW_CUSTOMIZE ? "xl:grid-cols-2" : ""}`}>
        {SHOW_CUSTOMIZE && (
          <section id="equipped" aria-labelledby="equipped-heading" className={`rise scroll-mt-24 ${profileCard}`} style={riseStyle(2)}>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <h2 id="equipped-heading" className="text-xl font-black uppercase sm:text-2xl">
                  {inv.equipTitle}
                  {dot}
                </h2>
                <p className="mt-1 text-sm font-semibold text-muted">{inv.equipDescription}</p>
              </div>
              <DialogButton dialogId="customize" className={buttonClasses({ variant: "secondary", size: "compact" })}>
                <SlidersHorizontal className="h-4 w-4" strokeWidth={2.5} aria-hidden="true" />
                {p.customize}
              </DialogButton>
            </div>
            <div className="mt-5 grid gap-4 sm:grid-cols-2">
              {[
                { key: "title", Icon: Award, label: inv.kinds.title, value: t.rewards.titles[title], tone: "bg-chip text-on-box" },
                { key: "frame", Icon: Square, label: inv.kinds.frame, value: frameName, tone: frame ? medalStyles[frame] : "bg-canvas text-muted" },
              ].map(({ key, Icon, label, value, tone }) => (
                <div key={key} className={`flex min-w-0 items-center gap-3 p-3 ${profileTile}`}>
                  <span className={`flex h-12 w-12 shrink-0 items-center justify-center border-[2px] border-line ${tone}`}>
                    <Icon className="h-6 w-6" strokeWidth={2.5} aria-hidden="true" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-xs font-black text-muted uppercase">{label}</span>
                    <span className="block text-base leading-tight font-black wrap-break-word 2xl:text-lg">{value}</span>
                  </span>
                </div>
              ))}
            </div>
          </section>
        )}

        <div className="rise" style={riseStyle(3)}>
          <BadgeTiles
            ids={stats.badges}
            pinned={profile.showcase}
            empty={p.noBadges}
            t={t}
            action={
              stats.badges.length > 0 && (
                <DialogButton dialogId="edit-pinned" className={profileLink}>
                  {p.edit}
                </DialogButton>
              )
            }
          />
        </div>
      </div>

      <div className="rise" style={riseStyle(4)}>
        <Milestones stats={stats} locale={locale} t={t} />
      </div>

      <FormDialog id="edit-profile" top title={p.editProfile} subtitle={p.shareDescription} closeLabel={a.close}>
        <ProfileForm initial={profile} t={p} sessionEnded={t.common.sessionEnded} unexpected={t.common.unexpected} />
      </FormDialog>

      {SHOW_CUSTOMIZE && (
        <FormDialog id="customize" title={p.customizeTitle} subtitle={inv.equipDescription} closeLabel={a.close}>
          <EquipForm
            initial={equipped}
            level={level.level}
            username={profile.username}
            labels={{
              profile: p,
              inventory: inv,
              rewards: t.rewards,
              medals: a.medals,
              sessionEnded: t.common.sessionEnded,
              unexpected: t.common.unexpected,
            }}
          />
        </FormDialog>
      )}

      <FormDialog id="edit-pinned" title={p.showcaseTitle} subtitle={fill(p.showcaseHint, { n: SHOWCASE_MAX })} closeLabel={a.close}>
        <ShowcasePicker
          earned={stats.badges}
          initial={profile.showcase}
          t={p}
          badgeNames={Object.fromEntries(stats.badges.map((id) => [id, badgeNameOf(id, a)]))}
          badgeCategories={Object.fromEntries(stats.badges.map((id) => [id, CATALOG_BADGES.get(id)?.category ?? ""]))}
          sessionEnded={t.common.sessionEnded}
          unexpected={t.common.unexpected}
        />
      </FormDialog>
    </div>
  );
}
