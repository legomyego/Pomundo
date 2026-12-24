"use client";

import { useCallback, useState } from "react";

const STORAGE_KEY = "pomona:suggest:v1";

/** Foods the user switched on or off in the suggestions of this browser. */
export function useSuggestChoices(): [Record<string, boolean>, (foodId: string, use: boolean) => void] {
  const [choices, setChoices] = useState<Record<string, boolean>>(() => {
    try {
      return JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? "{}") as Record<string, boolean>;
    } catch {
      return {};
    }
  });
  const choose = useCallback((foodId: string, use: boolean) => {
    setChoices((current) => {
      const next = { ...current, [foodId]: use };
      try {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      } catch {
        // Storage is full or blocked: the choice lasts until the page is closed.
      }
      return next;
    });
  }, []);
  return [choices, choose];
}
