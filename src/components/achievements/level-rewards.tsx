import { Award, Check, ChevronDown, Frame, MapPin, Palette, Snowflake, Zap } from "lucide-react";

import { medalStyles } from "@/components/achievements/medals";
import { fill } from "@/features/i18n/locales";
import type { PlatformDictionary } from "@/features/i18n/platform";
import { XP_BOOST_MAX, XP_BOOST_PER_LEVEL, xpBoost } from "@/features/leitner/xp";
import { rewardRoadmap, ROADMAP_MAX_LEVEL, type LevelReward } from "@/features/rewards/levels";

const card = "border-[3px] border-line shadow-brutal";

const KIND_ICONS = { title: Award, accent: Palette, frame: Frame, freeze: Snowflake, boost: Zap } as const;

// Everything a level brings, folded until asked for: the list is long.
export function LevelRewards({ level, t }: { level: number; t: PlatformDictionary }) {
  const inv = t.inventory;
  const r = t.rewards;
  const medals = t.achievements.medals;
  const roadmap = rewardRoadmap();

  const rewardName = (reward: LevelReward) => {
    switch (reward.kind) {
      case "title":
        return r.titles[reward.id];
      case "accent":
        return r.accents[reward.id];
      case "frame":
        return medals[reward.id];
      case "freeze":
        return inv.freezeReward;
      case "boost":
        return r.xpBoostReward;
    }
  };

  return (
    <details className="group">
      <summary className={`flex min-h-11 cursor-pointer list-none flex-wrap items-center gap-x-4 gap-y-2 bg-raised p-4 sm:px-5 ${card} focus-visible:outline-4 focus-visible:outline-offset-2 focus-visible:outline-primary [&::-webkit-details-marker]:hidden`}>
        <h2 className="text-xl font-black uppercase">{inv.roadmapTitle}</h2>
        <span className="inline-flex items-center gap-1.5 border-[2px] border-line bg-chip px-2 py-1 text-xs font-black text-on-box uppercase">
          <Zap className="h-3.5 w-3.5" aria-hidden="true" />
          {fill(r.xpBoost, { pct: Math.round(xpBoost(level) * 100) })}
        </span>
        <ChevronDown
          className="ml-auto h-5 w-5 shrink-0 transition-transform group-open:rotate-180 motion-reduce:transition-none"
          strokeWidth={3}
          aria-hidden="true"
        />
      </summary>
      <div className="mt-5">
          <p className="text-sm font-semibold text-muted">{fill(inv.roadmapLead, { to: ROADMAP_MAX_LEVEL })}</p>
          <p className="mb-5 text-sm font-semibold text-muted">
            {fill(r.xpBoostHint, {
              max: Math.round(XP_BOOST_MAX * 100),
              cap: 1 + Math.round(XP_BOOST_MAX / XP_BOOST_PER_LEVEL),
            })}
          </p>
          {level < roadmap[0].level && (
            <p className="mb-3 inline-flex items-center gap-1.5 border-[2px] border-line bg-mark px-2 py-1 text-xs font-black text-on-box uppercase shadow-brutal-sm">
              <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
              {inv.youAreHere} · {fill(inv.levelN, { level })}
            </p>
          )}
          <ol className="space-y-3 border-l-[3px] border-line pl-5 sm:pl-7">
            {roadmap.map((step, i) => {
              const reached = level >= step.level;
              // The marker sits after the last level already reached.
              const here = reached && (roadmap[i + 1]?.level ?? Infinity) > level;
              return (
                <li key={step.level} className="relative">
                  <span
                    aria-hidden="true"
                    className={`absolute top-3 -left-[calc(1.25rem+9px)] h-4 w-4 border-[3px] border-line sm:-left-[calc(1.75rem+9px)] ${
                      reached ? "bg-primary" : "bg-canvas"
                    }`}
                  />
                  <div
                    className={
                      reached
                        ? `flex flex-wrap items-center gap-2 bg-raised p-3 ${card}`
                        : "flex flex-wrap items-center gap-2 border-[3px] border-dashed border-line/60 p-3 text-muted"
                    }
                  >
                    <span
                      className={`inline-flex shrink-0 items-center gap-1 border-[2px] border-line px-2 py-1 text-xs font-black uppercase ${
                        reached ? "bg-primary text-on-primary" : "bg-canvas"
                      }`}
                    >
                      {reached && <Check className="h-3 w-3" strokeWidth={3} aria-hidden="true" />}
                      {fill(inv.levelN, { level: step.level })}
                      {reached && <span className="sr-only">· {inv.reached}</span>}
                    </span>
                    {step.rewards.map((reward) => {
                      const Icon = KIND_ICONS[reward.kind];
                      return (
                        <span
                          key={`${reward.kind}-${"id" in reward ? reward.id : step.level}`}
                          className={`inline-flex items-center gap-1.5 border-[2px] px-2 py-1 text-xs font-black ${
                            reached ? "border-line" : "border-dashed border-line/60"
                          } ${reached && reward.kind === "frame" ? medalStyles[reward.id] : ""}`}
                        >
                          <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                          <span className="sr-only">{inv.kinds[reward.kind]}:</span>
                          {rewardName(reward)}
                        </span>
                      );
                    })}
                  </div>
                  {here && (
                    <p className="mt-3 inline-flex items-center gap-1.5 border-[2px] border-line bg-mark px-2 py-1 text-xs font-black text-on-box uppercase shadow-brutal-sm">
                      <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
                      {inv.youAreHere} · {fill(inv.levelN, { level })}
                    </p>
                  )}
                </li>
              );
            })}
          </ol>
      </div>
    </details>
  );
}
