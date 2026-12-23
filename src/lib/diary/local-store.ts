"use client";

import { newId } from "@/lib/ids";
import { change, getData, resolveId } from "@/lib/store/store";
import type { DiaryEntry, MealSlot } from "./types";

// Diary actions. They change the browser copy at once; src/lib/store saves it to Supabase.

export const diaryActions = {
  addEntry(input: Omit<DiaryEntry, "id" | "createdAt">): void {
    const { meals } = getData();
    const wanted = resolveId(input.mealId);
    // The meal may have been deleted on another device while the dialog was open.
    const mealId = meals.some((m) => m.id === wanted) || meals.length === 0 ? wanted : meals[0].id;
    change({
      kind: "entry",
      op: "put",
      value: {
        ...input,
        mealId,
        ...(input.foodId && { foodId: resolveId(input.foodId) }),
        id: newId(),
        createdAt: new Date().toISOString(),
      },
    });
  },

  deleteEntry(id: string): void {
    change({ kind: "entry", op: "delete", id });
  },

  addMeal(name: string): string {
    const position = Math.max(-1, ...getData().meals.map((m) => m.position)) + 1;
    const meal: MealSlot = { id: newId(), key: null, name, position };
    change({ kind: "meal", op: "put", value: meal });
    return meal.id;
  },

  renameMeal(id: string, name: string): void {
    const trimmed = name.trim();
    const meal = getData().meals.find((m) => m.id === resolveId(id));
    if (!trimmed || !meal) return;
    change({ kind: "meal", op: "put", value: { ...meal, name: trimmed } });
  },

  /** Deletes the meal and all its entries on every day. */
  deleteMeal(id: string): void {
    change({ kind: "meal", op: "delete", id: resolveId(id) });
  },

  moveMeal(from: number, to: number): void {
    const meals = [...getData().meals];
    if (from === to || from < 0 || to < 0 || from >= meals.length || to >= meals.length) return;
    const [moved] = meals.splice(from, 1);
    meals.splice(to, 0, moved);
    change(
      ...meals.flatMap((meal, position) =>
        meal.position === position ? [] : [{ kind: "meal" as const, op: "put" as const, value: { ...meal, position } }],
      ),
    );
  },
};
