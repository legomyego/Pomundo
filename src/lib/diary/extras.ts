import type { FoodIndex } from "@/lib/foods/all-foods";
import type { Food } from "@/lib/foods/types";
import type { Recipe } from "@/lib/recipes/types";
import type { DiaryEntry } from "./types";

/** Nutrients beyond КБЖУ. They are not stored in the diary but counted from the foods. */
export const EXTRAS = ["fiber", "salt", "sugar"] as const;
export type Extra = (typeof EXTRAS)[number];

/** At least 25 g of fibre: WHO and EFSA. Less than 5 g of salt: WHO. See README for the links. */
export const FIBER_MIN_GRAMS = 25;
export const SALT_MAX_GRAMS = 5;

/** WHO: free sugars under 10% of energy. The foods only have total sugar, so this is not compared with it. */
export const freeSugarLimit = (kcal: number) => (kcal * 0.1) / 4;

export type ExtraTotal = {
  grams: number;
  /** Share of the day's calories, 0–1, that comes from foods where the nutrient is known. */
  coverage: number;
};

export function dayExtras(
  entries: DiaryEntry[],
  foods: FoodIndex,
  recipes: ReadonlyMap<string, Recipe>,
): Record<Extra, ExtraTotal> {
  const parts = entries.flatMap((e) => entryFoods(e, foods, recipes));
  const kcal = parts.reduce((sum, p) => sum + p.kcal, 0);
  const total = (key: Extra): ExtraTotal => {
    const known = parts.filter((p) => p.food && p.food[key] !== null);
    return {
      grams: known.reduce((sum, p) => sum + (p.food![key]! * p.grams) / 100, 0),
      coverage: kcal > 0 ? known.reduce((sum, p) => sum + p.kcal, 0) / kcal : 0,
    };
  };
  return { fiber: total("fiber"), salt: total("salt"), sugar: total("sugar") };
}

type Part = { food?: Food; grams: number; kcal: number };

function entryFoods(entry: DiaryEntry, foods: FoodIndex, recipes: ReadonlyMap<string, Recipe>): Part[] {
  const unknown: Part[] = [{ grams: 0, kcal: entry.kcal }];
  if (entry.grams === undefined) return unknown;
  if (entry.foodId) return [{ food: foods.get(entry.foodId), grams: entry.grams, kcal: entry.kcal }];

  const recipe = entry.recipeId ? recipes.get(entry.recipeId) : undefined;
  if (!recipe) return unknown;
  const dish = recipe.totalGrams ?? recipe.items.reduce((sum, i) => sum + i.grams, 0);
  if (dish <= 0) return unknown;
  return recipe.items.map((i) => {
    const grams = (i.grams * entry.grams!) / dish;
    const food = foods.get(i.foodId);
    // A missing ingredient has no known calories, but it still has to lower the coverage.
    return { food, grams, kcal: food ? (food.kcal * grams) / 100 : entry.kcal / recipe.items.length };
  });
}
