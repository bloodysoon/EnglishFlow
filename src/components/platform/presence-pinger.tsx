"use client";

import { useEffect } from "react";

import { touchPresenceAction } from "@/features/friends/actions/friends.action";

// While a platform page is visible: mark me seen now and every 2 minutes (the
// server keeps one write a minute and calls me online for 5).
export function PresencePinger() {
  useEffect(() => {
    const ping = () => document.visibilityState === "visible" && void touchPresenceAction();
    ping();
    const timer = setInterval(ping, 120_000);
    document.addEventListener("visibilitychange", ping);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", ping);
    };
  }, []);
  return null;
}
