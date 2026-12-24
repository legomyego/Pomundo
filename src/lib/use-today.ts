"use client";

import { useSyncExternalStore } from "react";
import { toDateKey } from "@/lib/dates";

const CHECK_MS = 30_000;

function subscribe(listener: () => void) {
  // An installed app stays open for days: timers sleep with the phone, so its return is watched too.
  const timer = setInterval(listener, CHECK_MS);
  document.addEventListener("visibilitychange", listener);
  window.addEventListener("focus", listener);
  return () => {
    clearInterval(timer);
    document.removeEventListener("visibilitychange", listener);
    window.removeEventListener("focus", listener);
  };
}

const getToday = () => toDateKey(new Date());

/** Today as YYYY-MM-DD. The screen is drawn again when the next day begins. */
export function useToday(): string {
  return useSyncExternalStore(subscribe, getToday, getToday);
}
