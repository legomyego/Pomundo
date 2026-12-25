"use client";

import { useSyncExternalStore } from "react";
import { THEME_EVENT, THEME_KEY, THEMES, type Theme } from "./theme-script";

function readTheme(): Theme {
  try {
    const saved = window.localStorage.getItem(THEME_KEY);
    return THEMES.find((t) => t === saved) ?? "auto";
  } catch {
    return "auto"; // Storage is blocked.
  }
}

/** THEME_SCRIPT listens to the event and repaints the page. */
export function setTheme(theme: Theme): void {
  try {
    window.localStorage.setItem(THEME_KEY, theme);
  } catch {
    // Storage is blocked: the phone's theme stays.
  }
  window.dispatchEvent(new Event(THEME_EVENT));
}

function subscribe(listener: () => void) {
  window.addEventListener(THEME_EVENT, listener);
  window.addEventListener("storage", listener);
  return () => {
    window.removeEventListener(THEME_EVENT, listener);
    window.removeEventListener("storage", listener);
  };
}

/** The theme chosen on this device. */
export function useTheme(): Theme {
  return useSyncExternalStore(subscribe, readTheme, () => "auto");
}
