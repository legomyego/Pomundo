"use client";

import { useSyncExternalStore } from "react";

// Foods that are always at home, such as salt or oil, and are not bought for the plan. Kept in this browser.

const STORAGE_KEY = "pomona:plan-skip:v1";
const EMPTY: string[] = [];
let ids: string[] | null = null;
const listeners = new Set<() => void>();

function read(): string[] {
  if (ids) return ids;
  try {
    const saved: unknown = JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? "[]");
    ids = Array.isArray(saved) ? (saved as string[]) : EMPTY;
  } catch {
    ids = EMPTY;
  }
  return ids;
}

export function setNotBuying(foodId: string, skip: boolean): void {
  const rest = read().filter((id) => id !== foodId);
  ids = skip ? [...rest, foodId] : rest;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(ids));
  } catch {
    // Storage is full or blocked: the choice lasts until the page is closed.
  }
  listeners.forEach((l) => l());
}

export function useNotBuying(): string[] {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    read,
    () => EMPTY,
  );
}
