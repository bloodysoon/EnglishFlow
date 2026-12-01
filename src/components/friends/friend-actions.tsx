"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Ban, Ellipsis, UserMinus } from "lucide-react";

import { Button } from "@/components/ui/button";
import { useDetailsDismiss } from "@/components/ui/use-details-dismiss";
import { updateFriendAction } from "@/features/friends/actions/friends.action";
import type { ProfileKind } from "@/features/friends/friends";
import { fill } from "@/features/i18n/locales";
import type { PlatformDictionary } from "@/features/i18n/platform";

type Action = "accept" | "remove" | "block";

// The buttons each relation offers (a list row or a profile). Removing a
// friend and blocking ask first. A stranger's "Add friend" is AddFriendForm.
const BUTTONS: Record<ProfileKind, { action: Action; label: keyof PlatformDictionary["friends"]; confirm?: "confirmRemove" | "confirmBlock" }[]> = {
  incoming: [
    { action: "accept", label: "accept" },
    { action: "remove", label: "decline" },
    { action: "block", label: "block", confirm: "confirmBlock" },
  ],
  friend: [
    { action: "remove", label: "remove", confirm: "confirmRemove" },
    { action: "block", label: "block", confirm: "confirmBlock" },
  ],
  outgoing: [
    { action: "remove", label: "cancel" },
    { action: "block", label: "block", confirm: "confirmBlock" },
  ],
  blocked: [{ action: "remove", label: "unblock" }],
  none: [{ action: "block", label: "block", confirm: "confirmBlock" }],
  self: [],
};

export function FriendActions({
  userId,
  username,
  kind,
  t,
  unexpected,
  menu = false,
}: {
  userId: string;
  username: string;
  kind: ProfileKind;
  t: PlatformDictionary["friends"];
  unexpected: string;
  menu?: boolean; // tuck the ones that ask first (remove, block) into a ⋯ menu
}) {
  const router = useRouter();
  const menuRef = useRef<HTMLDetailsElement>(null);
  useDetailsDismiss(menuRef);
  const inline = BUTTONS[kind].filter((b) => !(menu && b.confirm));
  const tucked = menu ? BUTTONS[kind].filter((b) => b.confirm) : [];
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);

  async function run(action: Action, confirmKey?: "confirmRemove" | "confirmBlock") {
    if (busy) return;
    if (menuRef.current) menuRef.current.open = false;
    if (confirmKey && !window.confirm(fill(t[confirmKey], { name: username }))) return;
    setBusy(true);
    setError(false);
    try {
      // The action revalidates /friends; refresh also redraws a profile page.
      const result = await updateFriendAction(action, userId);
      if (!result.success) setError(true);
      else router.refresh();
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      {inline.map((b) => (
        <Button
          key={b.label}
          type="button"
          size="sm"
          variant={b.action === "accept" ? "primary" : "secondary"}
          aria-disabled={busy || undefined}
          onClick={() => run(b.action, b.confirm)}
        >
          {t[b.label] as string}
        </Button>
      ))}
      {tucked.length > 0 && (
        <details ref={menuRef} className="group relative">
          <summary
            aria-label={t.more}
            title={t.more}
            className="
              lift-safe flex h-11 w-11 cursor-pointer list-none items-center justify-center
              border-[3px] border-line bg-raised text-fg shadow-brutal-sm
              transition-[transform,box-shadow,background-color] duration-150
              hover:-translate-y-0.5 hover:shadow-brutal-md group-open:bg-box-2 group-open:text-on-box
              motion-reduce:transition-none [&::-webkit-details-marker]:hidden
            "
          >
            <Ellipsis className="h-5 w-5" strokeWidth={3} aria-hidden="true" />
          </summary>
          <ul className="absolute top-full right-0 z-50 mt-3 min-w-48 border-[3px] border-line bg-raised text-fg shadow-brutal">
            {tucked.map((b) => {
              const Icon = b.action === "block" ? Ban : UserMinus;
              return (
                <li key={b.label} className="border-b-2 border-line last:border-b-0">
                  <button
                    type="button"
                    aria-disabled={busy || undefined}
                    onClick={() => run(b.action, b.confirm)}
                    className="flex min-h-11 w-full items-center gap-3 px-4 text-left font-black text-fg transition-colors duration-150 hover:bg-canvas focus-visible:bg-canvas focus-visible:outline-[3px] focus-visible:-outline-offset-[3px] focus-visible:outline-primary motion-reduce:transition-none"
                  >
                    <Icon className="h-4 w-4 shrink-0 text-mark" aria-hidden="true" />
                    {b.action === "block" ? t.blockUser : t.removeFriend}
                  </button>
                </li>
              );
            })}
          </ul>
        </details>
      )}
      {error && (
        <p role="alert" className="w-full text-sm font-bold text-mark">
          {unexpected}
        </p>
      )}
    </div>
  );
}
