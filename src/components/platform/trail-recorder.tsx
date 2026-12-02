"use client";

import { useEffect } from "react";

import { trailChange, writeTrail } from "@/features/navigation/trail";

// Notes which page every in-app link was clicked on, so PageTitle can lead back there.
// shortcut: router.push and redirects are not seen; those pages show their usual parent.
export function TrailRecorder() {
  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const link = (event.target as Element).closest?.<HTMLAnchorElement>("a[href]");
      if (!link || link.target === "_blank" || link.origin !== location.origin) return;

      const crumb = document.querySelector<HTMLAnchorElement>("a[data-crumb]")?.pathname ?? null;
      const change = trailChange({ from: location.pathname, to: link.pathname, crumb, inMenu: link.closest("aside") !== null });
      if (change === "keep") return;
      const label = document.querySelector("main h1")?.textContent?.trim().replace(/\.$/, "");
      writeTrail(link.pathname, change === "set" && label ? { href: location.pathname + location.search, label } : null);
    };
    // Capture: before the link itself navigates.
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, []);

  return null;
}
