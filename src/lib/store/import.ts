import type { MealSlot } from "@/lib/diary/types";
import type { Meal } from "@/lib/nutrition";
import { enqueue, rebase, type AppData, type Change, type PendingChange, type Snapshot } from "./data";

/** Names that handle_new_user() in supabase/migrations gives to the meals of a new user. */
export const DATABASE_MEAL_NAMES: Record<Meal, string> = {
  breakfast: "Завтрак",
  lunch: "Обед",
  dinner: "Ужин",
  snack: "Перекус",
};

export function databaseMealName(meal: MealSlot): string {
  return meal.name ?? (meal.key ? DATABASE_MEAL_NAMES[meal.key] : "");
}

const normalize = (name: string) => name.trim().toLowerCase();

/** Nothing but the four meals created at sign-up. */
function isUntouched(server: Snapshot): boolean {
  const defaults = Object.values(DATABASE_MEAL_NAMES);
  return (
    server.entries.length === 0 &&
    server.foods.length === 0 &&
    server.meals.length === defaults.length &&
    server.meals.every((m, i) => m.name === defaults[i])
  );
}

/**
 * First sign-in in this browser: what was recorded without an account is added to the database.
 * A new account takes over the browser's meal list as is. An account in use keeps its own list,
 * and meals are matched by name.
 * `aliases` maps browser ids of meals and foods to the database ids that replaced them.
 */
export function importLocalData(
  local: AppData,
  server: Snapshot,
  ownerId: string,
): { data: AppData; aliases: Map<string, string> } {
  const aliases = new Map<string, string>();
  const changes: Change[] = [];
  const deletions: Change[] = [];

  if (isUntouched(server)) {
    const free = new Map(server.meals.map((m) => [m.name, m]));
    local.meals.forEach((meal, position) => {
      const name = databaseMealName(meal);
      const defaultName = meal.key ? DATABASE_MEAL_NAMES[meal.key] : name;
      const match = free.get(defaultName);
      if (match) {
        free.delete(defaultName);
        aliases.set(meal.id, match.id);
        if (match.name === name && match.position === position) return;
      }
      changes.push({ kind: "meal", op: "put", value: { id: match?.id ?? meal.id, key: null, name, position } });
    });
    for (const unused of free.values()) deletions.push({ kind: "meal", op: "delete", id: unused.id });
  } else {
    let position = Math.max(-1, ...server.meals.map((m) => m.position));
    for (const meal of local.meals) {
      const name = databaseMealName(meal);
      const match = server.meals.find((m) => normalize(m.name ?? "") === normalize(name));
      const worthKeeping = meal.name !== null || local.entries.some((e) => e.mealId === meal.id);
      if (match) aliases.set(meal.id, match.id);
      else if (worthKeeping || server.meals.length === 0) {
        changes.push({ kind: "meal", op: "put", value: { id: meal.id, key: null, name, position: ++position } });
      } else aliases.set(meal.id, server.meals[0].id);
    }
  }

  for (const food of local.foods) {
    const match = food.barcode ? server.foods.find((f) => f.barcode === food.barcode) : undefined;
    if (match) aliases.set(food.id, match.id);
    else changes.push({ kind: "food", op: "put", value: food });
  }

  for (const entry of local.entries) {
    changes.push({
      kind: "entry",
      op: "put",
      value: {
        ...entry,
        mealId: aliases.get(entry.mealId) ?? entry.mealId,
        ...(entry.foodId && { foodId: aliases.get(entry.foodId) ?? entry.foodId }),
      },
    });
  }

  const outbox = [...changes, ...deletions].reduce<PendingChange[]>(enqueue, []);
  return { data: rebase(server, ownerId, outbox), aliases };
}
