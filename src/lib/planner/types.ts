import type { FoodState } from "@/lib/foods/types";
import type { Macros } from "@/lib/nutrition";

/** What to buy products for: the planned portion, the whole dish, or nothing (it is cooked already). */
export const BUY = ["portion", "dish", "none"] as const;
export type Buy = (typeof BUY)[number];

/** A food or a dish the user is going to eat. КБЖУ is for the portion. */
export type PlannedMeal = Macros & {
  id: string;
  date: string; // YYYY-MM-DD
  mealId: string;
  name: string;
  foodId: string | null;
  recipeId: string | null;
  grams: number;
  state: FoodState | null;
  buy: Buy;
  /** Already in the diary. */
  eaten: boolean;
  createdAt: string; // ISO
};
