"use client";

import { addDays } from "@/lib/dates";
import { addPlanned } from "@/lib/diary/add-dish";
import type { FoodIndex } from "@/lib/foods/all-foods";
import { newId } from "@/lib/ids";
import type { Change } from "@/lib/store/data";
import { batch, change, getData, resolveId } from "@/lib/store/store";
import type { PlannedMeal } from "./types";

export type PlannedInput = Omit<PlannedMeal, "id" | "eaten" | "createdAt">;

const put = (value: PlannedMeal): Change => ({ kind: "planned", op: "put", value });

export const plannerActions = {
  /** Returns the ids. */
  add(...items: PlannedInput[]): string[] {
    const now = Date.now();
    const meals = items.map((item, i) => ({
      ...item,
      mealId: resolveId(item.mealId),
      foodId: item.foodId && resolveId(item.foodId),
      id: newId(),
      eaten: false,
      createdAt: new Date(now + i).toISOString(),
    }));
    change(...meals.map(put));
    return meals.map((m) => m.id);
  },

  delete(...ids: string[]): void {
    change(...ids.map((id): Change => ({ kind: "planned", op: "delete", id })));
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
    batch(() => {
      for (const item of items) {
        addPlanned(item, item.mealId, foods);
        plannerActions.setEaten(item, true);
      }
    });
  },
};
