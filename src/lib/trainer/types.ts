import type { FoodState } from "@/lib/foods/types";
import type { Macros } from "@/lib/nutrition";

/** One line of a trainer's plan for a day. КБЖУ is for the whole line. */
export type PlanItem = Macros & {
  id: string;
  date: string; // YYYY-MM-DD
  /** Name of a meal of the client. */
  meal: string;
  name: string;
  foodId: string | null;
  recipeId: string | null;
  grams: number | null;
  state: FoodState | null;
  /** The client put it into the diary. */
  eaten: boolean;
  createdAt: string; // ISO
};

export type Client = {
  id: string;
  name: string | null;
  targets: Macros | null;
  /** The client's meals in their order. */
  meals: string[];
};
