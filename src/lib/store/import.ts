import type { MealSlot } from "@/lib/diary/types";
import { DEFAULT_MEALS, type Meal } from "@/lib/nutrition";
import { pantryItemId } from "@/lib/pantry/ids";
import type { Profile } from "@/lib/profile/types";
import { measurementId } from "@/lib/body/measurements";
import { weightId } from "@/lib/weight/ids";
import { enqueue, PROFILE_ID, rebase, type AppData, type Change, type PendingChange, type Snapshot } from "./data";

/** Names that handle_new_user() in supabase/migrations gives to the meals of a new user, and gave to the snack before. */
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

/** Nothing but the three meals created at sign-up. */
function isUntouched(server: Snapshot): boolean {
  const defaults = DEFAULT_MEALS.map((key) => DATABASE_MEAL_NAMES[key]);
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
 * `aliases` maps browser ids of meals, foods and stock items to the database ids that replaced them.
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

  const foodId = (id: string) => aliases.get(id) ?? id;

  for (const recipe of local.recipes) {
    const items = recipe.items.map((i) => ({ ...i, foodId: foodId(i.foodId) }));
    changes.push({ kind: "recipe", op: "put", value: { ...recipe, items } });
  }

  // What is already in the database wins, only the blanks are filled in.
  const blanks = Object.entries(local.profile).filter(
    ([key, value]) => key !== "householdId" && value !== null && server.profile[key as keyof Profile] === null,
  );
  if (blanks.length > 0) {
    changes.push({ kind: "profile", op: "put", value: { id: PROFILE_ID, patch: Object.fromEntries(blanks) } });
  }

  for (const item of local.pantry) {
    const newFoodId = foodId(item.foodId);
    const match = server.pantry.find((i) => i.foodId === newFoodId);
    const id = match?.id ?? pantryItemId(server.profile.householdId, newFoodId);
    aliases.set(item.id, id);
    if (!match) changes.push({ kind: "pantryItem", op: "put", value: { ...item, id, foodId: newFoodId } });
  }

  for (const item of local.shopping) {
    const value = { ...item, foodId: item.foodId && foodId(item.foodId) };
    changes.push({ kind: "shopping", op: "put", value });
  }

  for (const entry of local.entries) {
    changes.push({
      kind: "entry",
      op: "put",
      value: {
        ...entry,
        mealId: aliases.get(entry.mealId) ?? entry.mealId,
        ...(entry.foodId && { foodId: foodId(entry.foodId) }),
      },
    });
  }

  for (const move of local.moves) {
    changes.push({ kind: "move", op: "put", value: { ...move, itemId: aliases.get(move.itemId) ?? move.itemId } });
  }

  for (const w of local.weights) {
    // What is already in the database wins.
    if (server.weights.some((s) => s.date === w.date)) continue;
    changes.push({ kind: "weight", op: "put", value: { ...w, id: weightId(ownerId, w.date) } });
  }

  for (const w of local.water) changes.push({ kind: "water", op: "put", value: w });
  for (const m of local.measurements) {
    if (server.measurements.some((s) => s.date === m.date)) continue;
    changes.push({ kind: "measurement", op: "put", value: { ...m, id: measurementId(ownerId, m.date) } });
  }

  const mealId = (id: string) => aliases.get(id) ?? id;
  for (const template of local.templates) {
    const items = template.items.map((i) => ({
      ...i,
      mealId: mealId(i.mealId),
      ...(i.foodId && { foodId: foodId(i.foodId) }),
    }));
    changes.push({ kind: "template", op: "put", value: { ...template, items } });
  }
  for (const p of local.planned) {
    const value = { ...p, mealId: mealId(p.mealId), foodId: p.foodId && foodId(p.foodId) };
    changes.push({ kind: "planned", op: "put", value });
  }

  const outbox = [...changes, ...deletions].reduce<PendingChange[]>(enqueue, []);
  return { data: rebase(server, ownerId, outbox), aliases };
}
