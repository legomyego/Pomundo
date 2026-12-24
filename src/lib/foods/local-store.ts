"use client";

import { newId } from "@/lib/ids";
import { change, getData, resolveId } from "@/lib/store/store";
import type { Food, FoodInput } from "./types";

// Foods the user has already met. They live in the browser copy; src/lib/store saves them to Supabase.

const findOwn = (barcode: string) => getData().foods.find((f) => f.barcode === barcode) ?? null;

/** The user's own product, or the one the family already has in stock. */
export function findFoodByBarcode(barcode: string): Food | null {
  return findOwn(barcode) ?? getData().usedFoods.find((f) => f.barcode === barcode) ?? null;
}

/** A product that is about to be used. One of the family's is used as it is, others are saved as the user's own. */
export function keepFood(food: FoodInput): Food {
  const family = "id" in food ? getData().usedFoods.find((f) => f.id === food.id) : undefined;
  return family ?? saveFood(food);
}

/**
 * Adds the food, or updates the saved one and keeps its id. The saved one is found by `id` or by barcode.
 * Shared foods are not the user's, so correcting one creates the user's own copy.
 */
export function saveFood(input: FoodInput, id: string | null = null): Food {
  const existing =
    (id && getData().foods.find((f) => f.id === resolveId(id))) || (input.barcode ? findOwn(input.barcode) : null);
  const food: Food = {
    ...input,
    id: existing?.id ?? newId(),
    createdAt: existing?.createdAt ?? new Date().toISOString(),
  };
  change({ kind: "food", op: "put", value: food });
  return food;
}
