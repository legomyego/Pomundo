"use client";

import { addDays } from "@/lib/dates";
import { addDish } from "@/lib/diary/add-dish";
import { diaryActions } from "@/lib/diary/local-store";
import type { FoodIndex } from "@/lib/foods/all-foods";
import { newId } from "@/lib/ids";
import type { Change } from "@/lib/store/data";
import { change, getData, resolveId } from "@/lib/store/store";
import type { PlannedMeal } from "./types";

export type PlannedInput = Omit<PlannedMeal, "id" | "eaten" | "createdAt">;

const put = (value: PlannedMeal): Change => ({ kind: "planned", op: "put", value });

export const plannerActions = {
  add(...items: PlannedInput[]): void {
    const now = Date.now();
    change(
      ...items.map((item, i) =>
        put({
          ...item,
          mealId: resolveId(item.mealId),
          foodId: item.foodId && resolveId(item.foodId),
          id: newId(),
          eaten: false,
          createdAt: new Date(now + i).toISOString(),
        }),
      ),
    );
  },

  delete(id: string): void {
    change({ kind: "planned", op: "delete", id });
  },

  setEaten(item: PlannedMeal, eaten: boolean): void {
    change(put({ ...item, eaten }));
  },

  /** The plan of the week before, once more. */
  repeatWeek(monday: string): void {
    const from = addDays(monday, -7);
    plannerActions.add(
      ...getData()
        .planned.filter((p) => p.date >= from && p.date < monday)
        .map((p) => ({ ...p, date: addDays(p.date, 7) })),
    );
  },

  /** Puts what was planned into the diary; what is at home goes out of the stock. */
  eat(items: PlannedMeal[], foods: FoodIndex): void {
    for (const item of items) {
      const { recipes, planRecipes } = getData();
      const { date, mealId, name, grams, kcal, protein, fat, carbs } = item;
      const macros = { kcal, protein, fat, carbs };
      const recipe = [...recipes, ...planRecipes].find((r) => r.id === item.recipeId) ?? null;
      const food = item.foodId ? (foods.get(item.foodId) ?? null) : null;
      if (food || recipe) addDish({ date, mealId, name, food, recipe, grams, macros }, foods);
      else diaryActions.addEntry({ ...macros, date, mealId, note: name });
      plannerActions.setEaten(item, true);
    }
  },
};
