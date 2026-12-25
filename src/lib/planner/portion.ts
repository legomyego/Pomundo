import type { Food } from "@/lib/foods/types";
import { macrosForGrams, type Macros } from "@/lib/nutrition";
import type { Recipe } from "@/lib/recipes/types";
import type { PlannedMeal } from "./types";

/** What a line of a plan says about the food, whoever the plan is for. */
export type Portion = Macros & Pick<PlannedMeal, "name" | "foodId" | "recipeId" | "grams" | "state">;

export const foodPortion = (food: Food, grams: number): Portion => ({
  ...macrosForGrams(food, grams),
  name: food.name,
  foodId: food.id,
  recipeId: null,
  grams,
  state: food.state ?? null,
});

export const recipePortion = (recipe: Recipe, per100: Macros, grams: number): Portion => ({
  ...macrosForGrams(per100, grams),
  name: recipe.name,
  foodId: null,
  recipeId: recipe.id,
  grams,
  state: null,
});
