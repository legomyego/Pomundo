"use client";

import { useSyncExternalStore } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { reportError } from "@/lib/problems/report";
import { readSharedFoods } from "@/lib/store/remote";
import type { CatalogFood } from "./types";

// Shared base foods (foods.owner_id is null) are the same for everyone and change rarely.
// They are kept apart from the user's own data and read again once a day, so search works offline.

const STORAGE_KEY = "pomona:catalog:v1";
const MAX_AGE_MS = 24 * 60 * 60 * 1000;
const RETRY_MS = 60_000;

type Catalog = { readAt: number; foods: CatalogFood[] };

const EMPTY: CatalogFood[] = [];
let catalog: Catalog | null = null;
let lastAttempt = 0;
const listeners = new Set<() => void>();

function load(): Catalog {
  try {
    const saved = JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? "null") as Catalog | null;
    if (Array.isArray(saved?.foods)) return saved;
  } catch {
    // Corrupt or unavailable storage: read from the database again.
  }
  return { readAt: 0, foods: EMPTY };
}

function getCatalog(): CatalogFood[] {
  catalog ??= load();
  return catalog.foods;
}

/** Never throws: without the shared foods the rest of the app works as usual. */
export async function refreshCatalog(db: SupabaseClient): Promise<void> {
  const isFresh = getCatalog().length > 0 && Date.now() - catalog!.readAt < MAX_AGE_MS;
  if (isFresh || Date.now() - lastAttempt < RETRY_MS) return;
  lastAttempt = Date.now();
  try {
    const foods = await readSharedFoods(db);
    catalog = { readAt: Date.now(), foods };
    listeners.forEach((l) => l());
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(catalog));
  } catch (e) {
    console.warn("Shared foods were not updated:", e);
    reportError("catalog", e);
  }
}

export function useCatalog(): CatalogFood[] {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    getCatalog,
    () => EMPTY,
  );
}
