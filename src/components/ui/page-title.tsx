"use client";

import { useSyncExternalStore, type ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";

import { parseCrumb, readTrail, type Crumb } from "@/features/navigation/trail";

// Written only as the page is being left, so there is nothing to listen to.
const subscribe = () => () => {};

// A page's title, led by the page it was opened from: "DASHBOARD / ACHIEVEMENTS.", a quiet link back.
// Opened from the menu it shows its `parent`, if it has one.
// When it doesn't fit one row the title drops under the link.
export function PageTitle({
  parent = null,
  children,
  as: Heading = "h1",
  size = "text-3xl sm:text-4xl", // when the title stands alone
}: {
  parent?: Crumb | null;
  children: ReactNode;
  as?: "h1" | "h2";
  size?: string;
}) {
  const pathname = usePathname();
  const stored = useSyncExternalStore(subscribe, () => readTrail(pathname), () => null);
  const crumb = parseCrumb(stored) ?? parent;

  return (
    <div
      className={`flex min-w-0 flex-wrap items-baseline gap-x-2.5 font-black tracking-tight uppercase sm:gap-x-4 ${
        crumb ? "text-xl sm:text-4xl" : size
      }`}
    >
      {crumb && (
        <Link
          href={crumb.href}
          data-crumb
          className="group font-display relative inline-flex min-w-0 items-baseline gap-2.5 text-muted transition-colors duration-150 before:absolute before:-inset-x-1 before:-inset-y-2 hover:text-fg motion-reduce:transition-none sm:gap-4"
        >
          <span className="min-w-0 wrap-anywhere decoration-primary decoration-[3px] underline-offset-[6px] group-hover:underline">{crumb.label}</span>
          <span aria-hidden="true" className="text-primary transition-transform duration-150 group-hover:-translate-x-1 motion-reduce:transition-none">
            /
          </span>
        </Link>
      )}
      <Heading className="min-w-0 wrap-anywhere">
        {children}
        <span className="text-primary">.</span>
      </Heading>
    </div>
  );
}
