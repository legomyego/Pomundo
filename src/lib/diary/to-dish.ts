"use client";

import type { FoodIndex } from "@/lib/foods/all-foods";
import { dishRecipeId } from "@/lib/foods/kinds";
import { newId } from "@/lib/ids";
import { round2 } from "@/lib/numbers";
import { sumMacros } from "@/lib/nutrition";
import { move, putBack, returnedUses } from "@/lib/pantry/actions";
import { recipeFacts } from "@/lib/recipes/calc";
import type { Recipe, RecipeInput, RecipeItem } from "@/lib/recipes/types";
import type { AppData } from "@/lib/store/data";
import { change, getData, resolveId } from "@/lib/store/store";
import type { DiaryEntry } from "./types";

// Foods written down one by one become a dish: a recipe is made of them, and it can take their place in the diary.

type Recipes = Pick<AppData, "recipes" | "planRecipes">;

/** What was eaten, by product: a dish is taken apart. Empty = only the totals were written down. */
function entryItems(entry: DiaryEntry, foods: FoodIndex, { recipes, planRecipes }: Recipes): RecipeItem[] {
  const { foodId, grams } = entry;
  if (!grams) return [];
  const food = foodId ? foods.get(foodId) : undefined;
  const recipeId = entry.recipeId ?? (food && dishRecipeId(food));
  const recipe = recipeId ? [...recipes, ...planRecipes].find((r) => r.id === recipeId) : undefined;
  if (recipe) {
    // A dish cooked for several days was weighed, so its serving differs from the one by the recipe.
    const whole = food?.pieceGrams ? food.pieceGrams * recipe.servings : recipeFacts(recipe, foods).grams;
    return whole > 0 ? recipe.items.map((i) => ({ ...i, grams: (i.grams * grams) / whole })) : [];
  }
  return foodId ? [{ foodId, grams }] : [];
}

/** A recipe of everything in these entries, each product once. null = there are no products in them. */
export function recipeFromEntries(entries: DiaryEntry[], foods: FoodIndex, recipes: Recipes): RecipeInput | null {
  const total = new Map<string, number>();
  for (const { foodId, grams } of entries.flatMap((e) => entryItems(e, foods, recipes))) {
    total.set(foodId, (total.get(foodId) ?? 0) + grams);
  }
  const items = [...total]
    .map(([foodId, grams]) => ({ foodId, grams: Math.round(grams * 10) / 10 }))
    .filter((i) => i.grams > 0);
  return items.length > 0 ? { name: "", servings: 1, totalGrams: null, notes: null, items } : null;
}

/**
 * Puts the dish in the place of the entries it was made of. What was eaten stays as it was: the КБЖУ and what was
 * taken out of the stock. An entry with a product that is not in the recipe stays too.
 * Returns whether anything was replaced.
 */
export function replaceWithDish(entryIds: string[], recipe: Recipe, foods: FoodIndex): boolean {
  const data = getData();
  const wanted = new Set(entryIds.map(resolveId));
  const inDish = new Set(recipe.items.map((i) => i.foodId));
  const replaced = data.entries.filter((e) => {
    if (!wanted.has(e.id)) return false;
    const items = entryItems(e, foods, data);
    return items.length > 0 && items.every((i) => inDish.has(resolveId(i.foodId)));
  });
  if (replaced.length === 0) return false;

  const [first] = replaced;
  const ids = replaced.map((e) => e.id);
  const macros = sumMacros(replaced);
  const { per100 } = recipeFacts(recipe, foods);
  // The recipe may be for more than was eaten, so the weight of the eaten part is found by its calories.
  const grams =
    macros.kcal > 0 && per100.kcal > 0
      ? (macros.kcal / per100.kcal) * 100
      : replaced.reduce((sum, e) => sum + (e.grams ?? 0), 0);
  const dish: DiaryEntry = {
    kcal: round2(macros.kcal),
    protein: round2(macros.protein),
    fat: round2(macros.fat),
    carbs: round2(macros.carbs),
    id: newId(),
    date: first.date,
    mealId: first.mealId,
    note: recipe.name,
    recipeId: recipe.id,
    grams: Math.max(round2(grams), 0.01),
    ...(replaced.some((e) => e.fromPantry) && { fromPantry: true }),
    createdAt: first.createdAt,
  };
  change(
    // The stock stays as it is. Only the link moves to the new entry, so that deleting it puts the products back.
    // An adjustment, because the products are already counted as eaten.
    ...putBack(ids),
    ...ids.map((id) => ({ kind: "entry" as const, op: "delete" as const, id })),
    { kind: "entry", op: "put", value: dish },
    ...returnedUses(ids).map(({ itemId, grams }) =>
      move({ itemId, deltaGrams: -grams, reason: "adjustment", diaryEntryId: dish.id }),
    ),
  );
  return true;
}
