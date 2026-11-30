"use client";

import { useEffect, useRef, type ReactNode } from "react";

const KEY = "elevo:celebrated-unlocks";

// Plays the "just unlocked" pop on a fresh reward once per browser, not on every visit (the ids already celebrated are
// kept in localStorage). Reduced motion: the CSS leaves it still.
export function CelebrateOnce({ id, fresh, children }: { id: string; fresh: boolean; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!fresh) return;
    try {
      const seen: string[] = JSON.parse(localStorage.getItem(KEY) ?? "[]");
      if (seen.includes(id)) return;
      localStorage.setItem(KEY, JSON.stringify([...seen, id].slice(-50)));
    } catch {
      return; // storage unavailable: no celebration rather than one on every visit
    }
    ref.current?.classList.add("celebrate");
  }, [fresh, id]);
  return (
    <div ref={ref} className="h-full">
      {children}
    </div>
  );
}
