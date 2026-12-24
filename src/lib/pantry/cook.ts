"use client";

import type { FoodIndex } from "@/lib/foods/all-foods";
import { dishRef, isDish } from "@/lib/foods/kinds";
import type { Food } from "@/lib/foods/types";
import { stableId } from "@/lib/ids";
import { round2 } from "@/lib/numbers";
import { recipeFacts } from "@/lib/recipes/calc";
import type { Recipe } from "@/lib/recipes/types";
import type { AppData } from "@/lib/store/data";
import { change, getData } from "@/lib/store/store";
import type { StockUse } from "@/lib/diary/types";
import { move } from "./actions";
import { withBatch } from "./expiry";
import { pantryItemId } from "./ids";
import { spendReservations } from "./reserve";
import { planIngredients, type StockPlan } from "./stock";
import type { PantryItem, PantryMove } from "./types";

// Cooking for several days: the products go out of the stock and the dish comes in. All moves of one cooking
// have the same time, which is how the app knows later what the dish was made of.

export type Cooking = {
  recipe: Recipe;
  servings: number;
  /** Weight of everything that was cooked. */
  grams: number;
  /** YYYY-MM-DD, null = not written down. */
  bestBefore: string | null;
};

type Nutrients = Pick<Food, "kcal" | "protein" | "fat" | "carbs" | "fiber" | "sugar" | "salt">;
const NUTRIENTS = ["kcal", "protein", "fat", "carbs", "fiber", "sugar", "salt"] as const;

/** Pure fat has about this much, so more means that the weight of the dish is wrong. */
export const MAX_KCAL = 900;

/** Per 100 g of the cooked dish. null = one of the products has no data. */
export function cookedNutrients({ recipe, servings, grams }: Omit<Cooking, "bestBefore">, foods: FoodIndex): Nutrients {
  const share = servings / recipe.servings / grams; // of the recipe, in a gram of the dish
  const per100 = (key: keyof Nutrients) => {
    let sum = 0;
    for (const i of recipe.items) {
      const value = foods.get(i.foodId)?.[key] ?? null;
      if (value === null) return null;
      sum += value * i.grams;
    }
    return round2(sum * share);
  };
  return {
    kcal: per100("kcal") ?? 0,
    protein: per100("protein") ?? 0,
    fat: per100("fat") ?? 0,
    carbs: per100("carbs") ?? 0,
    fiber: per100("fiber"),
    sugar: per100("sugar"),
    salt: per100("salt"),
  };
}

/** The products for this many servings that are at home. */
export function planCooking(recipe: Recipe, servings: number, pantry: PantryItem[], foods: FoodIndex): StockPlan[] {
  const { grams } = recipeFacts(recipe, foods);
  return grams > 0 ? planIngredients(recipe, grams, (grams * servings) / recipe.servings, pantry, foods) : [];
}

/** One use per stock item, never more than there is: dry and cooked rice may come from the same package. */
function toUses(plans: StockPlan[]): StockUse[] {
  const needed = new Map<PantryItem, number>();
  for (const { item, grams } of plans) needed.set(item, (needed.get(item) ?? 0) + grams);
  return [...needed]
    .map(([item, grams]) => ({ itemId: item.id, grams: Math.min(round2(grams), item.gramsLeft) }))
    .filter((u) => u.grams > 0);
}

export function cook(cooking: Cooking, foods: FoodIndex): void {
  const { recipe, servings, grams, bestBefore } = cooking;
  const { pantry, profile, foods: own } = getData();
  const now = new Date().toISOString();
  const uses = toUses(planCooking(recipe, servings, pantry, foods));

  const id = stableId(`dish|${recipe.id}`);
  const existing = pantry.find((i) => i.foodId === id);
  const saved = own.find((f) => f.id === id);
  const left = existing?.gramsLeft ?? 0;

  // What is left from the last time is mixed with the new, so the total stays right.
  const values = cookedNutrients(cooking, foods);
  if (saved && left > 0) {
    for (const key of NUTRIENTS) {
      const [old, fresh] = [saved[key], values[key]];
      const mixed = old === null || fresh === null ? null : round2((old * left + fresh * grams) / (left + grams));
      Object.assign(values, { [key]: mixed });
    }
  }
  const food: Food = {
    ...values,
    id,
    name: recipe.name,
    brand: null,
    barcode: null,
    state: null,
    packageGrams: null,
    pieceGrams: round2(grams / servings),
    source: "user",
    sourceRef: dishRef(recipe.id),
    createdAt: saved?.createdAt ?? now,
  };
  const item: PantryItem = {
    id: existing?.id ?? pantryItemId(profile.householdId, id),
    foodId: id,
    gramsLeft: left,
    packageGrams: round2(left + grams),
    lowThresholdGrams: 0, // Nobody buys it, and once eaten it leaves the list.
    batches: withBatch({ gramsLeft: left, batches: existing?.batches }, grams, bestBefore),
    createdAt: existing?.createdAt ?? now,
  };
  change(
    { kind: "food", op: "put", value: food },
    { kind: "pantryItem", op: "put", value: item },
    ...uses.map((u) => move({ itemId: u.itemId, deltaGrams: -u.grams, reason: "eaten", createdAt: now })),
    move({ itemId: item.id, deltaGrams: grams, reason: "purchase", createdAt: now }),
    ...spendReservations(recipe.id, uses),
  );
}

const sameTime = (a: PantryMove, b: PantryMove) => Date.parse(a.createdAt) === Date.parse(b.createdAt);
const isIngredientMove = (m: PantryMove) => m.reason === "eaten" && m.diaryEntryId === null;

/** The dish a product went into, null = it was not cooked. */
export function cookedInto(m: PantryMove, { moves, pantry }: Pick<AppData, "moves" | "pantry">, foods: FoodIndex): Food | null {
  if (!isIngredientMove(m)) return null;
  for (const other of moves) {
    if (other.reason !== "purchase" || !sameTime(m, other)) continue;
    const food = foods.get(pantry.find((i) => i.id === other.itemId)?.foodId ?? "");
    if (food && isDish(food)) return food;
  }
  return null;
}

/** The last cooking, while nothing has been taken from it and nothing was left from the time before. */
export function untouchedCooking(item: PantryItem, moves: PantryMove[]): PantryMove | null {
  const latest = moves
    .filter((m) => m.itemId === item.id)
    .reduce<PantryMove | null>((a, b) => (a && Date.parse(a.createdAt) > Date.parse(b.createdAt) ? a : b), null);
  return latest?.reason === "purchase" && latest.deltaGrams === item.gramsLeft ? latest : null;
}

/** Written down by mistake: the dish goes away and its products come back. */
export function undoCooking(item: PantryItem): void {
  const { moves } = getData();
  const cooked = untouchedCooking(item, moves);
  if (!cooked) return;
  change(
    ...moves
      .filter((m) => isIngredientMove(m) && sameTime(m, cooked))
      .map((m) => move({ itemId: m.itemId, deltaGrams: -m.deltaGrams, reason: "adjustment" })),
    move({ itemId: item.id, deltaGrams: -item.gramsLeft, reason: "adjustment" }),
  );
}
