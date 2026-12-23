import type { FoodState } from "@/lib/foods/types";
import type { Macros, Meal } from "@/lib/nutrition";

/** A meal slot the user owns: can be renamed, reordered, added and deleted. */
export type MealSlot = {
  id: string;
  /** Default slots created in the browser keep their translation key until renamed or saved to the database. */
  key: Meal | null;
  /** Custom name; null = use the translated default for `key`. */
  name: string | null;
  position: number;
};

/** Quick entry (totals typed by hand) or a food entry (foodId + grams). КБЖУ is always stored as eaten. */
export type DiaryEntry = Macros & {
  id: string;
  date: string; // YYYY-MM-DD, local
  mealId: string;
  /** Label of a quick entry, or the food name at the time of writing. */
  note: string | null;
  /** Set together with grams. Missing in quick entries. */
  foodId?: string;
  grams?: number;
  /** Which weight `grams` is. Missing when the food has no state. */
  state?: FoodState;
  createdAt: string; // ISO
};

/** An entry made from a food, before it gets a meal and a date. */
export type FoodEntryInput = Macros & { note: string; foodId: string; grams: number; state?: FoodState };
