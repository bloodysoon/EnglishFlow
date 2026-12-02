import { Crown } from "lucide-react";

import { frameStyles } from "@/components/achievements/medals";
import type { Medal } from "@/features/rewards/levels";

// The learner's initial inside their frame.
export function ProfileAvatar({ username, frame, className }: { username: string | null; frame: Medal | null; className: string }) {
  return (
    <span
      aria-hidden="true"
      className={`font-display m-1.5 flex shrink-0 items-center justify-center border-[3px] border-line bg-chip font-black text-on-box uppercase ${className} ${
        frame ? `outline-[6px] outline-solid ${frameStyles[frame]}` : ""
      }`}
    >
      {(username ?? "?").charAt(0)}
    </span>
  );
}

// The title on a ribbon: its right edge is notched.
export function TitleRibbon({ label, title }: { label: string; title: string }) {
  return (
    <p className="inline-flex max-w-full items-center gap-2 bg-primary py-1.5 pr-5 pl-2 text-xs sm:pr-6 sm:pl-3 font-black text-on-primary uppercase [clip-path:polygon(0_0,100%_0,calc(100%-10px)_50%,100%_100%,0_100%)] sm:text-base">
      <Crown className="h-4 w-4 shrink-0 max-[359px]:hidden sm:h-5 sm:w-5" strokeWidth={2.5} aria-hidden="true" />
      <span className="sr-only">{label}:</span>
      <span className="min-w-0 wrap-anywhere">{title}</span>
    </p>
  );
}
