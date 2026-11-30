"use client";

import { useRef, type ReactNode } from "react";

// Makes an achievement card open its details: a transparent button stretched over the card (the card's own markup
// stays as it is), and a native modal <dialog> with the details the server rendered. Esc, the Close button and a
// click on the backdrop close it; focus returns to the card.
export function DetailDialog({ label, title, closeLabel, children }: { label: string; title: string; closeLabel: string; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  return (
    <>
      <button
        type="button"
        aria-label={label}
        aria-haspopup="dialog"
        onClick={() => ref.current?.showModal()}
        className="absolute inset-0 z-10 cursor-pointer focus-visible:outline-4 focus-visible:outline-offset-2 focus-visible:outline-primary"
        data-testid="card-open"
      />
      <dialog
        ref={ref}
        aria-label={title}
        onClick={(e) => e.target === ref.current && ref.current.close()}
        className="detail-dialog m-auto max-h-[85vh] w-[min(32rem,calc(100vw-2rem))] border-[3px] border-line bg-raised p-0 text-fg shadow-brutal backdrop:bg-black/55"
        data-testid="achievement-dialog"
      >
        <div className="space-y-5 p-6">
          <h2 className="text-2xl leading-tight font-black uppercase">{title}</h2>
          {children}
          <form method="dialog">
            <button type="submit" className="w-full border-[3px] border-line bg-surface px-4 py-3 text-sm font-black uppercase shadow-brutal-sm active:translate-y-0.5 active:shadow-none">
              {closeLabel}
            </button>
          </form>
        </div>
      </dialog>
    </>
  );
}
