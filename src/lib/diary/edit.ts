"use client";

import type { FoodIndex } from "@/lib/foods/all-foods";
import { round2 } from "@/lib/numbers";
import { macrosForGrams, type Macros } from "@/lib/nutrition";
import { eat, move, returnedUses } from "@/lib/pantry/actions";
import { isUnknownAmount, planRecipeStock, planStock } from "@/lib/pantry/stock";
import { addSpentReservations } from "@/lib/pantry/reserve";
import { recipeFacts } from "@/lib/recipes/calc";
import { findRecipe } from "@/lib/recipes/find";
import type { Change } from "@/lib/store/data";
import { change, getData, resolveId } from "@/lib/store/store";
import type { DiaryEntry, StockUse } from "./types";

// Correcting an entry that is already in the diary: the rest of a dessert is left for tomorrow.

const FIELDS = ["kcal", "protein", "fat", "carbs"] as const;

/** КБЖУ of `share` of what was eaten. */
export const partOf = (eaten: Macros, share: number): Macros => ({
  kcal: round2(eaten.kcal * share),
  protein: round2(eaten.protein * share),
  fat: round2(eaten.fat * share),
  carbs: round2(eaten.carbs * share),
});

/**
 * КБЖУ per 100 g of what was eaten. They come from the entry, because the food or the recipe may have been corrected
 * since. While they are the same, `source` is used: a small portion is rounded too much to be multiplied.
 */
export function entryPer100(entry: DiaryEntry & { grams: number }, source: Macros | null): Macros {
  if (source) {
    const eaten = macrosForGrams(source, entry.grams);
    if (FIELDS.every((f) => Math.abs(eaten[f] - entry[f]) < 0.011)) return source;
  }
  const part = (value: number) => (value * 100) / entry.grams;
  return { kcal: part(entry.kcal), protein: part(entry.protein), fat: part(entry.fat), carbs: part(entry.carbs) };
}

/**
 * How the stock changes when the entry is of `grams` instead: more than zero is taken, less than zero goes back.
 * Only what was taken for this entry counts. Empty = it was not written off the stock.
 */
export function stockDifference(entry: DiaryEntry, grams: number, foods: FoodIndex): StockUse[] {
  const taken = returnedUses([entry.id]);
  if (taken.length === 0 || !entry.grams) return [];

  // The stock may have been too small for the whole portion, so find out how much was needed.
  const data = getData();
  const takenOf = new Map(taken.map((u) => [u.itemId, u.grams]));
  const before = data.pantry.map((i) => ({ ...i, gramsLeft: round2(i.gramsLeft + (takenOf.get(i.id) ?? 0)) }));
  const recipe = findRecipe(data, entry.recipeId);
  const food = entry.foodId ? foods.get(entry.foodId) : undefined;
  const dishGrams = recipe ? recipeFacts(recipe, foods).grams : 0;
  const plans =
    recipe && dishGrams > 0
      ? planRecipeStock(recipe, dishGrams, entry.grams, before, foods)
      : [food ? planStock(food, entry.grams, before, foods) : null].filter((p) => p !== null);
  const needed = new Map<string, number>();
  for (const p of plans) needed.set(p.item.id, (needed.get(p.item.id) ?? 0) + p.grams);

  const ratio = grams / entry.grams;
  return taken.flatMap(({ itemId, grams: was }) => {
    const need = Math.max(needed.get(itemId) ?? 0, was);
    const item = data.pantry.find((i) => i.id === itemId);
    const left = item && !isUnknownAmount(item) ? item.gramsLeft : 0;
    const more = ratio > 1 ? Math.min(need * (ratio - 1), left) : Math.min(need * ratio, was) - was;
    const difference = round2(more);
    return difference === 0 ? [] : [{ itemId, grams: difference }];
  });
}

const find = (id: string) => getData().entries.find((e) => e.id === resolveId(id));

/** Another amount of the same food or dish. The stock follows it. */
export function changeAmount(id: string, grams: number, per100: Macros, foods: FoodIndex): void {
  const entry = find(id);
  if (!entry) return; // Deleted on another device while the dialog was open.
  const difference = stockDifference(entry, grams, foods);
  const more = difference.filter((u) => u.grams > 0);
  change(
    { kind: "entry", op: "put", value: { ...entry, ...macrosForGrams(per100, grams), grams: round2(grams) } },
    ...eat(more, entry.id),
    ...(entry.recipeId ? addSpentReservations(entry.recipeId, more, entry.id) : []),
    // Linked to the entry, so that deleting it later puts back only what is still taken.
    ...difference.flatMap((u): Change[] =>
      u.grams < 0
        ? [move({ itemId: u.itemId, deltaGrams: -u.grams, reason: "adjustment", diaryEntryId: entry.id })]
        : [],
    ),
  );
}

/** Another name or totals of an entry without a weight. */
export function changeTotals(id: string, totals: Macros & Pick<DiaryEntry, "note">): void {
  const entry = find(id);
  if (entry) change({ kind: "entry", op: "put", value: { ...entry, ...totals } });
}
