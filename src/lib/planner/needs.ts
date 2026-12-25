import type { FoodIndex } from "@/lib/foods/all-foods";
import { isDish, isWater } from "@/lib/foods/kinds";
import type { Food } from "@/lib/foods/types";
import { round2 } from "@/lib/numbers";
import { freeStock } from "@/lib/pantry/reserve";
import { cookedItem, cookedRatio, planStock, recipeNeeds } from "@/lib/pantry/stock";
import type { PantryItem } from "@/lib/pantry/types";
import { recipeFacts } from "@/lib/recipes/calc";
import type { AppData } from "@/lib/store/data";
import type { PlannedMeal } from "./types";

export type PlanNeed = { grams: number; dishes: string[] };
export type PlanNeeds = ReadonlyMap<string, PlanNeed>;

export const NO_NEEDS: PlanNeeds = new Map();

type Data = Pick<AppData, "planned" | "pantry" | "reservations" | "recipes">;

/** What the stock is shared out to: a planned meal, or one that is only being thought over. */
export type StockTaker = Pick<PlannedMeal, "foodId" | "recipeId" | "grams" | "buy">;
export type Missing = { foodId: string; grams: number };
export type PlanLacks = ReadonlyMap<string, { name: string; missing: Missing[] }>;

export const NO_LACKS: PlanLacks = new Map();

/** `grams` is what has to be cooked: less than planned when a part of the dish is ready. */
function products({ foodId, recipeId, buy }: StockTaker, grams: number, recipes: AppData["recipes"], foods: FoodIndex) {
  if (foodId) return [{ foodId, grams }];
  const recipe = recipes.find((r) => r.id === recipeId);
  const whole = recipe ? recipeFacts(recipe, foods).grams : 0;
  return recipe && whole > 0 ? recipeNeeds(recipe, whole, buy === "dish" ? whole : grams) : [];
}

/** Shops sell dry rice, not cooked: the same product by its dry weight, converted by calories like the stock. */
function asBought(food: Food | undefined, need: Missing, foods: FoodIndex): Missing {
  if (food?.state !== "cooked") return need;
  for (const dry of foods.values()) {
    if (dry.state === "dry" && dry.name === food.name && dry.kcal > 0) {
      return { foodId: dry.id, grams: (need.grams * food.kcal) / dry.kcal };
    }
  }
  return need;
}

/** Shares the stock out in the given order: what each one lacks, and what is left at home after all of them. */
export function shareStock(
  takers: StockTaker[],
  stock: PantryItem[],
  recipes: AppData["recipes"],
  foods: FoodIndex,
): { missing: Missing[][]; left: PantryItem[] } {
  let pantry = stock;
  const take = (id: string, grams: number) => {
    pantry = pantry.map((i) => (i.id === id ? { ...i, gramsLeft: round2(i.gramsLeft - grams) } : i));
  };
  const missing = takers.map((item) => {
    const cooked = item.recipeId ? cookedItem(item.recipeId, pantry, foods) : null;
    const recipe = cooked && recipes.find((r) => r.id === item.recipeId);
    // Grams of the plan are by the recipe, grams of the stock are of the dish as it was weighed.
    const ratio = recipe ? cookedRatio(recipe, recipeFacts(recipe, foods).grams, cooked, foods) : 1;
    const ready = cooked ? Math.min(cooked.gramsLeft / ratio, item.grams) : 0;
    if (cooked) take(cooked.id, ready * ratio);
    // "none": it is cooked already, so nothing more is taken and nothing is bought.
    if (item.grams - ready < 1 || item.buy === "none") return [];
    return products(item, item.grams - ready, recipes, foods).flatMap((need) => {
      const food = foods.get(need.foodId);
      if (food && isWater(food)) return [];
      const plan = food ? planStock(food, need.grams, pantry, foods) : null;
      // The stock may be of the dry product when the recipe has the cooked one.
      const grams = plan?.grams ?? need.grams;
      const taken = plan ? Math.min(grams, plan.item.gramsLeft) : 0;
      if (plan) take(plan.item.id, taken);
      const rest = grams - taken;
      // A cooked dish is not sold, but the next meal must not get the same portion.
      if (rest < 1 || (food && isDish(food))) return [];
      return [plan ? { foodId: plan.item.foodId, grams: rest } : asBought(food, { ...need, grams: rest }, foods)];
    });
  });
  return { missing, left: pantry };
}

/** The stock without what is set aside, except for these dishes: what is set aside for them is there for them. */
export function stockForDishes(
  { pantry, reservations }: Pick<Data, "pantry" | "reservations">,
  recipeIds: Iterable<string | null>,
): PantryItem[] {
  const dishes = new Set(recipeIds);
  return freeStock({ pantry, reservations: reservations.filter((r) => !dishes.has(r.recipeId)) });
}

/** Planned meals that are still to be eaten, the earliest first. */
export const openPlans = (planned: PlannedMeal[], today: string): PlannedMeal[] =>
  planned
    .filter((p) => !p.eaten && p.date >= today)
    .sort((a, b) => a.date.localeCompare(b.date) || a.createdAt.localeCompare(b.createdAt));

/** What each planned meal from today on lacks at home, by its id. Earlier days take the stock first. */
export function planLacks(data: Data, foods: FoodIndex, today: string): PlanLacks {
  const planned = openPlans(data.planned, today);
  if (planned.length === 0) return NO_LACKS;
  const stock = stockForDishes(data, planned.map((p) => p.recipeId));
  const { missing } = shareStock(planned, stock, data.recipes, foods);
  return new Map(planned.flatMap((p, i) => (p.buy === "none" ? [] : [[p.id, { name: p.name, missing: missing[i] }]])));
}

/** What has to be bought for the plan, by food. */
export function plannedNeeds(lacks: PlanLacks): PlanNeeds {
  const needs = new Map<string, PlanNeed>();
  for (const { name, missing } of lacks.values()) {
    for (const { foodId, grams } of missing) {
      const old = needs.get(foodId) ?? { grams: 0, dishes: [] };
      needs.set(foodId, { grams: old.grams + grams, dishes: [...new Set([...old.dishes, name])] });
    }
  }
  return new Map([...needs].map(([id, n]) => [id, { ...n, grams: Math.ceil(n.grams) }]));
}
