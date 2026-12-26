"use client";

import type { FoodIndex } from "@/lib/foods/all-foods";
import { round2 } from "@/lib/numbers";
import { planRecipeStock, planStock, toStockUse, type StockPlan } from "@/lib/pantry/stock";
import { recipeFacts } from "@/lib/recipes/calc";
import { findRecipe } from "@/lib/recipes/find";
import type { AppData } from "@/lib/store/data";
import { batch, getData } from "@/lib/store/store";
import { diaryActions } from "./local-store";
import type { DiaryEntry } from "./types";

/** An entry, or a line of a template. */
type Copyable = Omit<DiaryEntry, "id" | "date" | "mealId" | "createdAt">;

type StockData = Pick<AppData, "pantry" | "recipes" | "planRecipes">;

/** What each entry would take out of the stock if it were eaten once more. */
export function planCopyStock(entries: Copyable[], data: StockData, foods: FoodIndex): StockPlan[][] {
  // Two entries may need the same food, so each one sees what the ones before it left.
  let pantry = data.pantry;
  return entries.map((entry) => {
    const plans = entryStock(entry, { ...data, pantry }, foods);
    const used = new Map(toStockUse(plans).map((u) => [u.itemId, u.grams]));
    pantry = pantry.map((i) => ({ ...i, gramsLeft: round2(i.gramsLeft - (used.get(i.id) ?? 0)) }));
    return plans;
  });
}

function entryStock(entry: Copyable, data: StockData, foods: FoodIndex): StockPlan[] {
  if (entry.grams === undefined) return [];
  if (entry.recipeId) {
    const recipe = findRecipe(data, entry.recipeId);
    const dishGrams = recipe ? recipeFacts(recipe, foods).grams : 0;
    return recipe && dishGrams > 0 ? planRecipeStock(recipe, dishGrams, entry.grams, data.pantry, foods) : [];
  }
  const food = entry.foodId ? foods.get(entry.foodId) : undefined;
  const plan = food && planStock(food, entry.grams, data.pantry, foods);
  return plan ? [plan] : [];
}

type Target = { date: string; mealId: string; fromStock: boolean };

/**
 * Writes the same entries, with the КБЖУ they have now, to another day or meal. Returns the new ids.
 * `data` is given when a dish is not among the recipes of the user.
 */
export function copyEntries(
  entries: Copyable[],
  { date, mealId, fromStock }: Target,
  foods: FoodIndex,
  data: StockData = getData(),
): string[] {
  const plans = fromStock ? planCopyStock(entries, data, foods) : [];
  const now = Date.now();
  return batch(() =>
    entries.map((entry, i) => {
      const { kcal, protein, fat, carbs, note, foodId, recipeId, grams, state } = entry;
      return diaryActions.addEntry({
        kcal,
        protein,
        fat,
        carbs,
        date,
        mealId,
        note,
        ...(foodId && { foodId }),
        ...(recipeId && { recipeId }),
        ...(grams !== undefined && { grams }),
        ...(state && { state }),
        fromStock: toStockUse(plans[i] ?? []),
        // The database sorts by this time, so the copies keep their order.
        createdAt: new Date(now + i).toISOString(),
      });
    }),
  );
}
