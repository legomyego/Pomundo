"use client";

import { useSyncExternalStore } from "react";
import { MEALS, type Macros } from "@/lib/nutrition";
import { newId } from "@/lib/ids";
import type { DiaryEntry, DiaryState, MealSlot } from "./types";

// Local-first storage in the browser (localStorage) until Supabase is connected.
// The actions below mirror what the Supabase version will do, so the UI won't change.

const STORAGE_KEY = "pomona:diary:v1";

function defaultState(): DiaryState {
  return {
    version: 1,
    meals: MEALS.map((key) => ({ id: newId(), key, name: null })),
    entries: [],
  };
}

let state: DiaryState | null = null;
const listeners = new Set<() => void>();

function load(): DiaryState {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as DiaryState;
      if (parsed?.version === 1 && Array.isArray(parsed.meals) && Array.isArray(parsed.entries)) return parsed;
    }
  } catch {
    // Corrupt or unavailable storage: start fresh.
  }
  const fresh = defaultState();
  persist(fresh);
  return fresh;
}

function persist(next: DiaryState) {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Storage full or blocked (private mode): keep working in memory.
  }
}

function getSnapshot(): DiaryState {
  if (!state) state = load();
  return state;
}

function setState(update: (s: DiaryState) => DiaryState) {
  state = update(getSnapshot());
  persist(state);
  listeners.forEach((l) => l());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  // Keep several open tabs in sync.
  const onStorage = (e: StorageEvent) => {
    if (e.key === STORAGE_KEY) {
      state = null;
      listener();
    }
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

/** Returns null during server render and the first client render (no localStorage there). */
export function useDiaryState(): DiaryState | null {
  return useSyncExternalStore(subscribe, getSnapshot, () => null);
}

export const diaryActions = {
  addEntry(input: { date: string; mealId: string; note: string | null } & Macros): void {
    const entry: DiaryEntry = { ...input, id: newId(), createdAt: new Date().toISOString() };
    setState((s) => ({ ...s, entries: [...s.entries, entry] }));
  },

  deleteEntry(id: string): void {
    setState((s) => ({ ...s, entries: s.entries.filter((e) => e.id !== id) }));
  },

  addMeal(name: string): string {
    const meal: MealSlot = { id: newId(), key: null, name };
    setState((s) => ({ ...s, meals: [...s.meals, meal] }));
    return meal.id;
  },

  renameMeal(id: string, name: string): void {
    const trimmed = name.trim();
    if (!trimmed) return;
    setState((s) => ({ ...s, meals: s.meals.map((m) => (m.id === id ? { ...m, name: trimmed } : m)) }));
  },

  /** Deletes the meal and all its entries on every day. */
  deleteMeal(id: string): void {
    setState((s) => ({
      ...s,
      meals: s.meals.filter((m) => m.id !== id),
      entries: s.entries.filter((e) => e.mealId !== id),
    }));
  },

  moveMeal(from: number, to: number): void {
    setState((s) => {
      if (from === to || from < 0 || to < 0 || from >= s.meals.length || to >= s.meals.length) return s;
      const meals = [...s.meals];
      const [moved] = meals.splice(from, 1);
      meals.splice(to, 0, moved);
      return { ...s, meals };
    });
  },
};
