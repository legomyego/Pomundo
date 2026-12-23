"use client";

import { newId } from "@/lib/ids";
import { change, getData, resolveId } from "@/lib/store/store";
import type { Food, FoodInput } from "./types";

// Foods the user has already met. They live in the browser copy; src/lib/store saves them to Supabase.

export function findFoodByBarcode(barcode: string): Food | null {
  return getData().foods.find((f) => f.barcode === barcode) ?? null;
}

/**
 * Adds the food, or updates the saved one and keeps its id. The saved one is found by `id` or by barcode.
 * Shared foods are not the user's, so correcting one creates the user's own copy.
 */
export function saveFood(input: FoodInput, id: string | null = null): Food {
  const existing =
    (id && getData().foods.find((f) => f.id === resolveId(id))) ||
    (input.barcode ? findFoodByBarcode(input.barcode) : null);
  const food: Food = {
    ...input,
    id: existing?.id ?? newId(),
    createdAt: existing?.createdAt ?? new Date().toISOString(),
  };
  change({ kind: "food", op: "put", value: food });
  return food;
}
