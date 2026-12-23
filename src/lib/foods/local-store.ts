"use client";

import { newId } from "@/lib/ids";
import { change, getData } from "@/lib/store/store";
import type { Food, FoodInput } from "./types";

// Foods the user has already met. They live in the browser copy; src/lib/store saves them to Supabase.

export function findFoodByBarcode(barcode: string): Food | null {
  return getData().foods.find((f) => f.barcode === barcode) ?? null;
}

/** Adds the food, or updates the saved one with the same barcode and keeps its id. */
export function saveFood(input: FoodInput): Food {
  const existing = input.barcode ? findFoodByBarcode(input.barcode) : null;
  const food: Food = {
    ...input,
    id: existing?.id ?? newId(),
    createdAt: existing?.createdAt ?? new Date().toISOString(),
  };
  change({ kind: "food", op: "put", value: food });
  return food;
}
