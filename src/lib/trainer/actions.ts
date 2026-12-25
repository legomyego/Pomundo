"use client";

import { addPlanned } from "@/lib/diary/add-dish";
import type { FoodIndex } from "@/lib/foods/all-foods";
import { databaseMealName } from "@/lib/store/import";
import { batch, change, getData } from "@/lib/store/store";
import type { PlanItem } from "./types";

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** Puts what was planned into the diary. */
export function eatPlanned(items: PlanItem[], foods: FoodIndex): void {
  batch(() => {
    for (const item of items) {
      const { meals } = getData();
      // The meal may have been renamed since the plan was written.
      const meal = meals.find((m) => same(databaseMealName(m), item.meal)) ?? meals.at(-1);
      if (!meal) return;
      addPlanned(item, meal.id, foods);
      change({ kind: "planItem", op: "put", value: { id: item.id, eaten: true } });
    }
  });
}
