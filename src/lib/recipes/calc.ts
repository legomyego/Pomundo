import type { FoodIndex } from "@/lib/foods/all-foods";
import { macrosForGrams, sumMacros, type Macros } from "@/lib/nutrition";
import type { Recipe } from "./types";

export type RecipeFacts = {
  /** Weight of the whole dish. */
  grams: number;
  total: Macros;
  per100: Macros;
  perServing: Macros;
  servingGrams: number;
  /** Ingredients whose data is not loaded, so the numbers are not to be trusted. */
  missing: number;
};

export function recipeFacts(recipe: Pick<Recipe, "items" | "servings" | "totalGrams">, foods: FoodIndex): RecipeFacts {
  const known = recipe.items.flatMap((i) => {
    const food = foods.get(i.foodId);
    return food ? [macrosForGrams(food, i.grams)] : [];
  });
  const total = sumMacros(known);
  const grams = recipe.totalGrams ?? recipe.items.reduce((sum, i) => sum + i.grams, 0);
  const part = (share: number): Macros => ({
    kcal: total.kcal * share,
    protein: total.protein * share,
    fat: total.fat * share,
    carbs: total.carbs * share,
  });
  return {
    grams,
    total,
    per100: part(grams > 0 ? 100 / grams : 0),
    perServing: part(1 / recipe.servings),
    servingGrams: grams / recipe.servings,
    missing: recipe.items.length - known.length,
  };
}
