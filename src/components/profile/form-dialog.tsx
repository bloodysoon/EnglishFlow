"use client";

import { useState, type ComponentProps, type ReactNode } from "react";
import { X } from "lucide-react";

import { Button } from "@/components/ui/button";

// Opens the FormDialog with this id.
export function DialogButton({ dialogId, ...props }: ComponentProps<"button"> & { dialogId: string }) {
  return (
    <button
      type="button"
      aria-haspopup="dialog"
      onClick={() => (document.getElementById(dialogId) as HTMLDialogElement | null)?.showModal()}
      {...props}
    />
  );
}

// A native modal with a fixed header; its content (a DialogForm, a list) scrolls between that and a fixed footer.
// Phones: a bottom sheet, or (top) at the top of the screen so the keyboard never covers its inputs.
export function FormDialog({
  id,
  title,
  subtitle,
  closeLabel,
  top = false,
  children,
}: {
  id: string;
  title: string;
  subtitle?: string;
  closeLabel: string;
  top?: boolean;
  children: ReactNode;
}) {
  // Closing remounts the form, so whatever was not saved is forgotten.
  const [session, setSession] = useState(0);
  return (
    <dialog
      id={id}
      aria-labelledby={`${id}-title`}
      // React bubbles close: a details dialog opened inside must not remount (and scroll up) this one.
      onClose={(e) => e.target === e.currentTarget && setSession((n) => n + 1)}
      // mousedown, not click: selecting text past the edge must not close it.
      onMouseDown={(e) => e.target === e.currentTarget && e.currentTarget.close()}
      className={`detail-dialog m-auto max-h-[min(94dvh,44rem)] w-full max-w-none flex-col overflow-hidden border-[3px] border-line bg-raised p-0 text-fg shadow-brutal backdrop:bg-black/55 open:flex sm:w-[min(36rem,calc(100vw-2rem))] ${
        top ? "max-sm:mt-[env(safe-area-inset-top)]" : "max-sm:mb-0"
      }`}
    >
      <header className="flex shrink-0 items-start justify-between gap-4 border-b-[3px] border-line px-4 py-3 sm:px-6 sm:py-4">
        <div className="min-w-0">
          <h2 id={`${id}-title`} className="text-xl leading-tight font-black uppercase sm:text-2xl">
            {title}
          </h2>
          {subtitle && <p className="mt-1 text-sm font-semibold text-muted">{subtitle}</p>}
        </div>
        <button
          type="button"
          aria-label={closeLabel}
          onClick={(e) => e.currentTarget.closest("dialog")?.close()}
          className="flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center border-[2px] border-line bg-surface shadow-brutal-sm hover:bg-box-2 hover:text-on-box"
        >
          <X className="h-5 w-5" strokeWidth={2.5} aria-hidden="true" />
        </button>
      </header>
      <div key={session} className="contents">
        {children}
      </div>
    </dialog>
  );
}

export type FormStatus = { kind: "saved" } | { kind: "error"; message: string } | null;

// fixed: stays above the scrolling body (tabs, preview).
export function DialogForm({
  onSubmit,
  isSaving,
  changed,
  status,
  labels,
  fixed,
  children,
}: {
  onSubmit: (event: React.SubmitEvent<HTMLFormElement>) => void;
  isSaving: boolean;
  changed: boolean;
  status: FormStatus;
  labels: { saveChanges: string; saving: string; saved: string; cancel: string };
  fixed?: ReactNode;
  children: ReactNode;
}) {
  return (
    <form onSubmit={onSubmit} className="flex min-h-0 flex-1 flex-col">
      {fixed}
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-4 sm:px-6 sm:py-5">{children}</div>
      <footer className="shrink-0 border-t-[3px] border-line bg-raised p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-6 sm:pt-4">
        <p role="status" className="text-sm font-bold not-empty:mb-3">
          {status?.kind === "saved" && labels.saved}
          {status?.kind === "error" && <span className="text-mark">{status.message}</span>}
        </p>
        <div className="flex justify-end gap-3">
          <Button
            variant="secondary"
            size="toolbar"
            className="max-sm:flex-auto"
            onClick={(e) => e.currentTarget.closest("dialog")?.close()}
          >
            {labels.cancel}
          </Button>
          <Button type="submit" size="toolbar" className="max-sm:flex-auto" aria-disabled={isSaving || !changed}>
            {isSaving ? labels.saving : labels.saveChanges}
          </Button>
        </div>
      </footer>
    </form>
  );
}
