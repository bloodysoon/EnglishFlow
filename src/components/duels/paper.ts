import type { CSSProperties } from "react";

import type { AccentId } from "@/features/rewards/levels";

// A light "paper" island on either theme (the Duels panels, result cards and rows, as designed):
// the light palette's surfaces, ink and boxes (globals.css :root), so cream cards and dark
// outlines read the same on the dark page. The accent keeps the learner's colour in its
// light-theme shade (globals.css [data-accent]).
const LIGHT_ACCENT: Record<AccentId, string> = { forest: "#2f6b5c", ocean: "#2c5f7c", clay: "#9a4f3a", plum: "#6b4a7a", honey: "#7f5d14", midnight: "#34405a" };

export function paperLight(accent: AccentId): CSSProperties {
  return {
    "--canvas": "#f3eee4",
    "--surface": "#fbf8f2",
    "--raised": "#fffdf8",
    "--fg": "#22201c",
    "--muted": "#5e574d",
    "--line": "#22201c",
    "--primary": LIGHT_ACCENT[accent],
    "--on-primary": "#fbf8f2",
    "--chip": "#a9cbb0",
    "--mark": "#e9937a",
    "--box-1": "#ee9f86",
    "--box-2": "#f0c872",
    "--box-3": "#a9cbb0",
    "--box-4": "#93c3cf",
    "--on-box": "#22201c",
    "--on-box-3": "#22201c",
    color: "var(--fg)",
  } as CSSProperties;
}

// A player's colour: the same name always gets the same box tone (the mobile app's toneFor).
const AVATAR_TONES = ["bg-box-1", "bg-box-2", "bg-box-3", "bg-box-4"];
export function avatarTone(name: string | null) {
  let h = 0;
  for (const c of name ?? "?") h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return AVATAR_TONES[h % AVATAR_TONES.length];
}
