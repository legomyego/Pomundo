"use client";

import { createStore } from "@/lib/browser-store";

export const PANTRY_SORTS = ["urgent", "left", "name"] as const;
export type PantrySort = (typeof PANTRY_SORTS)[number];

/** The order of the stock chosen in this browser. */
export const pantrySort = createStore<PantrySort>(
  "pomona:pantry-sort:v1",
  (saved) => PANTRY_SORTS.find((s) => s === saved) ?? "urgent",
  "urgent",
);
