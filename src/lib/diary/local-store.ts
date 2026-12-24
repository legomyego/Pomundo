"use client";

import { newId } from "@/lib/ids";
import { change, getData, resolveId } from "@/lib/store/store";
import { eat, putBack, returnedUses } from "@/lib/pantry/actions";
import { spendReservations } from "@/lib/pantry/reserve";
import type { DiaryEntry, MealSlot, StockUse } from "./types";

// Diary actions. They change the browser copy at once; src/lib/store saves it to Supabase.

type NewEntry = Omit<DiaryEntry, "id" | "createdAt"> & { createdAt?: string; fromStock?: StockUse[] };

/** A deleted entry and what went back to the stock with it. */
export type DeletedEntry = { entry: DiaryEntry; returned: StockUse[] };

export const diaryActions = {
  /** `fromStock` is taken out of the stock at home. Returns the id of the entry. */
  addEntry({ fromStock = [], createdAt = new Date().toISOString(), ...input }: NewEntry): string {
    const { meals, recipes, planRecipes } = getData();
    const wanted = resolveId(input.mealId);
    // The meal may have been deleted on another device while the dialog was open.
    const mealId = meals.some((m) => m.id === wanted) || meals.length === 0 ? wanted : meals[0].id;
    const id = newId();
    const eaten = eat(fromStock, id);
    // Templates and older entries may name a recipe deleted since; the database would refuse the entry.
    const { recipeId, ...rest } = input;
    const known = recipeId && [...recipes, ...planRecipes].some((r) => r.id === recipeId);
    change(
      {
        kind: "entry",
        op: "put",
        value: {
          ...rest,
          ...(known && { recipeId }),
          mealId,
          ...(input.foodId && { foodId: resolveId(input.foodId) }),
          ...(eaten.length > 0 && { fromPantry: true }),
          id,
          createdAt,
        },
      },
      ...eaten,
      ...(input.recipeId ? spendReservations(input.recipeId, fromStock) : []),
    );
    return id;
  },

  /** Adds entries that already have their ids, all at once. */
  importEntries(entries: DiaryEntry[]): void {
    change(...entries.map((value) => ({ kind: "entry" as const, op: "put" as const, value })));
  },

  /** What was taken from the stock for these entries goes back. */
  deleteEntries(ids: string[]): void {
    change(...putBack(ids), ...ids.map((id) => ({ kind: "entry" as const, op: "delete" as const, id })));
  },

  /** Returns what restoreEntry() needs to undo it. */
  deleteEntry(id: string): DeletedEntry | null {
    const entry = getData().entries.find((e) => e.id === id);
    if (!entry) return null;
    const returned = returnedUses([id]);
    diaryActions.deleteEntries([id]);
    return { entry, returned };
  },

  /** Under a new id: the moves of the deleted entry must not count for this one. */
  restoreEntry({ entry, returned }: DeletedEntry): void {
    const id = newId();
    change({ kind: "entry", op: "put", value: { ...entry, id } }, ...eat(returned, id));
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
