"use client";

import type { SupabaseClient } from "@supabase/supabase-js";
import { createStore } from "@/lib/browser-store";
import { reportError } from "@/lib/problems/report";
import { readSharedFoods } from "@/lib/store/read";
import type { CatalogFood } from "./types";

// Shared base foods (foods.owner_id is null) are the same for everyone and change rarely.
// They are kept apart from the user's own data and read again once a day, so search works offline.

const MAX_AGE_MS = 24 * 60 * 60 * 1000;
const RETRY_MS = 60_000;

type Catalog = { readAt: number; foods: CatalogFood[] };

const EMPTY: CatalogFood[] = [];
const NEVER_READ: Catalog = { readAt: 0, foods: EMPTY };
const store = createStore<Catalog>(
  "pomona:catalog:v1",
  (saved) => (Array.isArray((saved as Catalog | null)?.foods) ? (saved as Catalog) : NEVER_READ),
  NEVER_READ,
);
let lastAttempt = 0;

/** Never throws: without the shared foods the rest of the app works as usual. */
export async function refreshCatalog(db: SupabaseClient): Promise<void> {
  const { readAt, foods } = store.get();
  const isFresh = foods.length > 0 && Date.now() - readAt < MAX_AGE_MS;
  if (isFresh || Date.now() - lastAttempt < RETRY_MS) return;
  lastAttempt = Date.now();
  try {
    store.set({ readAt: Date.now(), foods: await readSharedFoods(db) }, (e) => reportError("catalog", e));
  } catch (e) {
    console.warn("Shared foods were not updated:", e);
    reportError("catalog", e);
  }
}

export const useCatalog = (): CatalogFood[] => store.use().foods;
