"use client";

import { createStore } from "@/lib/browser-store";

// Foods that are always at home, such as salt or oil, and are not bought for the plan. Kept in this browser.

const EMPTY: string[] = [];
const store = createStore<string[]>("pomona:plan-skip:v1", (saved) => (Array.isArray(saved) ? saved : EMPTY), EMPTY);

export function setNotBuying(foodId: string, skip: boolean): void {
  const rest = store.get().filter((id) => id !== foodId);
  store.set(skip ? [...rest, foodId] : rest);
}

export const useNotBuying = store.use;
