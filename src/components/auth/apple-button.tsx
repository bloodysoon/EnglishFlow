"use client";

import { useEffect, useState } from "react";

import type { AuthDictionary } from "@/features/i18n/auth";
import type { Locale } from "@/features/i18n/locales";
import { createClient } from "@/lib/supabase/client";

// "Continue with Apple": Supabase's Apple OAuth (PKCE). Apple sends the
// visitor back through /auth/callback, which exchanges the code and opens the
// app; the platform layout then sends new accounts (no nickname) to /welcome.
// Account linking is Supabase's: an Apple identity is its own user unless
// linked there, never merged here by email (private relay addresses included).
export function AppleButton({ locale, dict }: { locale: Locale; dict: Pick<AuthDictionary, "form" | "errors"> }) {
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);

  // Back from Apple's page via the browser's Back button: the page comes back
  // from the back/forward cache still "redirecting".
  useEffect(() => {
    const reset = (event: PageTransitionEvent) => event.persisted && setLoading(false);
    window.addEventListener("pageshow", reset);
    return () => window.removeEventListener("pageshow", reset);
  }, []);

  async function handleClick() {
    if (loading) return;
    setLoading(true);
    setFailed(false);
    try {
      const { error } = await createClient().auth.signInWithOAuth({
        provider: "apple",
        // The locale lets callback errors show in the visitor's language.
        options: { redirectTo: `${window.location.origin}/auth/callback?locale=${locale}` },
      });
      if (!error) return; // the browser is on its way to Apple
      console.error("[Auth] Apple sign-in did not start", { code: error.code, status: error.status });
    } catch {
      // network failure: same message
    }
    setFailed(true);
    setLoading(false);
  }

  return (
    <div className="flex flex-col gap-3">
      <button
        type="button"
        onClick={handleClick}
        aria-disabled={loading}
        className="
          lift-safe font-display inline-flex min-h-12 cursor-pointer items-center justify-center gap-3 border-[3px] border-line
          bg-black px-6 py-3 text-sm font-black text-white uppercase shadow-brutal-md
          transition-[transform,box-shadow] duration-150 motion-reduce:transition-none
          interactive:hover:-translate-y-1 interactive:hover:shadow-brutal
          interactive:active:translate-x-1 interactive:active:translate-y-1 interactive:active:shadow-none
          aria-disabled:cursor-wait aria-disabled:opacity-70
        "
      >
        {/* Apple's logo, as its guidelines ask for next to the label. */}
        <svg aria-hidden="true" viewBox="0 0 17 20" className="h-5 w-5 fill-current">
          <path d="M14.1 10.6c0-2.6 2.1-3.8 2.2-3.9-1.2-1.8-3.1-2-3.7-2-1.6-.2-3.1.9-3.9.9-.8 0-2-.9-3.4-.9C3.6 4.8 2 5.8 1.1 7.4c-1.9 3.2-.5 8 1.3 10.6.9 1.3 1.9 2.7 3.3 2.6 1.3-.1 1.8-.9 3.4-.9s2 .9 3.4.8c1.4 0 2.3-1.3 3.2-2.6 1-1.5 1.4-2.9 1.4-3-.1 0-2.9-1.1-3-4.3ZM11.5 3c.7-.9 1.2-2.1 1.1-3.3-1 0-2.3.7-3 1.6-.7.8-1.3 2-1.1 3.2 1.1.1 2.3-.6 3-1.5Z" />
        </svg>
        {loading ? dict.form.redirecting : dict.form.continueWithApple}
      </button>
      {failed && (
        <p role="alert" className="border-[3px] border-line bg-box-1 p-3 font-semibold text-on-box">
          {dict.errors.oauth_failed}
        </p>
      )}
      <p className="flex items-center gap-3 text-xs font-black text-muted uppercase" aria-hidden="true">
        <span className="h-[3px] flex-1 bg-line" />
        {dict.form.or}
        <span className="h-[3px] flex-1 bg-line" />
      </p>
    </div>
  );
}
