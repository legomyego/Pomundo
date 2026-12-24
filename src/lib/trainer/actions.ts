"use client";

import { addDish } from "@/lib/diary/add-dish";
import { diaryActions } from "@/lib/diary/local-store";
import type { FoodIndex } from "@/lib/foods/all-foods";
import { databaseMealName } from "@/lib/store/import";
import { change, getData } from "@/lib/store/store";
import type { PlanItem } from "./types";

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** Puts what was planned into the diary. */
export function eatPlanned(items: PlanItem[], foods: FoodIndex): void {
  for (const item of items) {
    const { meals, recipes, planRecipes } = getData();
    // The meal may have been renamed since the plan was written.
    const meal = meals.find((m) => same(databaseMealName(m), item.meal)) ?? meals.at(-1);
    if (!meal) return;
    const { id, date, name, grams, kcal, protein, fat, carbs } = item;
    const macros = { kcal, protein, fat, carbs };
    const recipe = [...recipes, ...planRecipes].find((r) => r.id === item.recipeId) ?? null;
    const food = item.foodId ? (foods.get(item.foodId) ?? null) : null;
    if (grams !== null && (food || recipe)) {
      addDish({ date, mealId: meal.id, name, food, recipe, grams, macros }, foods);
    } else {
      diaryActions.addEntry({ ...macros, date, mealId: meal.id, note: name });
    }
    change({ kind: "planItem", op: "put", value: { id, eaten: true } });
  }
}
