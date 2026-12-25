"use client";

import { useSyncExternalStore } from "react";
import type { DiaryEntry, MealSlot } from "@/lib/diary/types";
import type { Food } from "@/lib/foods/types";
import type { Macros } from "@/lib/nutrition";
import { reportError } from "@/lib/problems/report";
import { applyChange, emptyData, enqueue, unlinkMoves, type AppData, type Change } from "./data";

// The app always reads and writes this browser copy (localStorage), so it works offline.
// sync.ts sends the changes to Supabase and brings back what other devices saved.

export const STORAGE_KEY = "pomona:data:v2";
const OLD_DIARY_KEY = "pomona:diary:v1";
const OLD_FOODS_KEY = "pomona:foods:v1";

let data: AppData | null = null;
/** Browser ids replaced by database ids at the first sign-in: an open dialog may still hold the old ones. */
let aliases = new Map<string, string>();
const listeners = new Set<() => void>();
let onLocalChange: () => void = () => {};

function readJson<T>(key: string): T | null {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null; // Corrupt or unavailable storage.
  }
}

function writeJson(key: string, value: unknown): boolean {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch (e) {
    reportError("storage", e);
    return false; // Storage full or blocked (private mode): keep working in memory.
  }
}

/** Data written before the app could save to the database. */
function readOldFormat(): AppData | null {
  const diary = readJson<{ meals?: Omit<MealSlot, "position">[]; entries?: DiaryEntry[] }>(OLD_DIARY_KEY);
  const foods = readJson<{ foods?: Food[] }>(OLD_FOODS_KEY);
  if (!Array.isArray(diary?.meals) && !Array.isArray(foods?.foods)) return null;
  const fresh = emptyData();
  return {
    ...fresh,
    meals: Array.isArray(diary?.meals) ? diary.meals.map((m, position) => ({ ...m, position })) : fresh.meals,
    entries: Array.isArray(diary?.entries) ? diary.entries : [],
    foods: Array.isArray(foods?.foods) ? foods.foods : [],
  };
}

/** A copy saved by an earlier version of the app lacks what was added later. */
function complete(saved: (Partial<AppData> & { targets?: Macros | null }) | null): AppData | null {
  if (saved?.version !== 2) return null;
  const { targets, ...rest } = saved;
  const data = { ...emptyData(), ...rest };
  return targets && !saved.profile ? { ...data, profile: { ...data.profile, targets } } : data;
}

function load(): AppData {
  const saved = complete(readJson(STORAGE_KEY));
  if (saved) return saved;
  const initial = readOldFormat() ?? emptyData();
  if (writeJson(STORAGE_KEY, initial)) {
    window.localStorage.removeItem(OLD_DIARY_KEY);
    window.localStorage.removeItem(OLD_FOODS_KEY);
  }
  return initial;
}

export function getData(): AppData {
  if (!data) data = load();
  return data;
}

export function setData(next: AppData) {
  data = next;
  writeJson(STORAGE_KEY, next);
  listeners.forEach((l) => l());
}

/** Applies a change made by the user here and queues it for the database. */
export function change(...changes: Change[]) {
  const current = getData();
  const next = changes.reduce(applyChange, current);
  setData({
    ...next,
    // Without an owner there is nothing to queue: the first sign-in takes everything.
    outbox: current.ownerId ? unlinkMoves(changes.reduce(enqueue, current.outbox), next.entries) : [],
  });
  onLocalChange();
}

export function setLocalChangeHandler(handler: () => void) {
  onLocalChange = handler;
}

export function setAliases(next: Map<string, string>) {
  aliases = next;
}

export function resolveId(id: string): string {
  return aliases.get(id) ?? id;
}

/** Another account signed in: put this account's copy aside, so that its unsaved changes are not lost. */
export function switchOwner(ownerId: string) {
  const current = getData();
  if (current.ownerId) writeJson(`${STORAGE_KEY}:${current.ownerId}`, current);
  setData(complete(readJson(`${STORAGE_KEY}:${ownerId}`)) ?? { ...emptyData(), ownerId });
}

/** Signed out: the diary leaves the screen. Only what the database does not have yet is kept for its owner. */
export function putAside() {
  const current = getData();
  if (current.ownerId) {
    const key = `${STORAGE_KEY}:${current.ownerId}`;
    if (current.outbox.length > 0) writeJson(key, current);
    else window.localStorage.removeItem(key);
  }
  setData(emptyData());
}

/** Signed in again: brings back what putAside() kept. */
export function takeBack(ownerId: string) {
  const current = getData();
  if (current.ownerId || current.entries.length > 0) return;
  const kept = complete(readJson(`${STORAGE_KEY}:${ownerId}`));
  if (!kept) return;
  setData(kept);
  window.localStorage.removeItem(`${STORAGE_KEY}:${ownerId}`);
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  // Keep several open tabs in sync.
  const onStorage = (e: StorageEvent) => {
    if (e.key === STORAGE_KEY) {
      data = null;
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
export function useAppData(): AppData | null {
  return useSyncExternalStore(subscribe, getData, () => null);
}
