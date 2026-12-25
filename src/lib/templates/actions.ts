"use client";

import { copyEntries } from "@/lib/diary/copy";
import type { DiaryEntry } from "@/lib/diary/types";
import type { FoodIndex } from "@/lib/foods/all-foods";
import { newId } from "@/lib/ids";
import { batch, change } from "@/lib/store/store";
import type { MealTemplate, TemplateItem } from "./types";

function toItem(entry: DiaryEntry): TemplateItem {
  const { mealId, note, foodId, recipeId, grams, state, kcal, protein, fat, carbs } = entry;
  return { mealId, note, foodId, recipeId, grams, state, kcal, protein, fat, carbs };
}

export const templateActions = {
  save(kind: MealTemplate["kind"], name: string, entries: DiaryEntry[]): void {
    change({
      kind: "template",
      op: "put",
      value: { id: newId(), kind, name: name.trim(), items: entries.map(toItem), createdAt: new Date().toISOString() },
    });
  },

  delete(id: string): void {
    change({ kind: "template", op: "delete", id });
  },
};

/**
 * Writes the items to a day and takes them out of the stock. Without `mealId` each goes to its own meal.
 * Returns the ids of the new entries, so that it can be undone.
 */
export function addAgain(items: TemplateItem[], date: string, mealId: string | null, foods: FoodIndex): string[] {
  const meals = mealId ? [mealId] : [...new Set(items.map((i) => i.mealId))];
  return batch(() =>
    meals.flatMap((id) =>
      copyEntries(mealId ? items : items.filter((i) => i.mealId === id), { date, mealId: id, fromStock: true }, foods),
    ),
  );
}
