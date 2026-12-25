import type { FoodIndex } from "@/lib/foods/all-foods";
import { isDish, isWater } from "@/lib/foods/kinds";
import type { Food } from "@/lib/foods/types";
import { daysToExpiry, SOON_DAYS } from "@/lib/pantry/expiry";
import { cookedItem, isRemoved, planStock, recipeNeeds } from "@/lib/pantry/stock";
import type { PantryItem } from "@/lib/pantry/types";
import { openPlans, shareStock, stockForDishes, type Missing, type StockTaker } from "@/lib/planner/needs";
import { recipeFacts } from "@/lib/recipes/calc";
import type { Recipe } from "@/lib/recipes/types";
import type { AppData } from "@/lib/store/data";
import type { MealShape } from "./shape";
import { isIngredient, type SuggestInput } from "./suggest";

// What a day can be put together from: the stock that is really free, and what the user usually eats.

export type DayContext = {
  data: Pick<AppData, "meals" | "entries" | "pantry" | "reservations" | "recipes" | "planned">;
  foods: FoodIndex;
  /** The day that is being planned, YYYY-MM-DD. */
  date: string;
  today: string;
  /** Foods switched on or off by the user, see skip.ts. */
  choices: Record<string, boolean>;
  /** What lunch and dinner are made of. */
  shape: MealShape;
  /** Always at home and never bought for the plan, see not-buying.ts. */
  atHome: readonly string[];
};

/** Shares the stock out to the plans up to this day, then to `takers`. */
export function shareForDay({ data, foods, date, today }: DayContext, takers: StockTaker[]) {
  const before = openPlans(data.planned, today).filter((p) => p.date <= date && p.buy !== "none");
  const all = [...before, ...takers];
  const stock = stockForDishes(data, all.map((t) => t.recipeId));
  const { missing, left } = shareStock(all, stock, data.recipes, foods);
  return { missing: missing.slice(before.length), left };
}

/** What each of `takers` lacks at home, without what the user never buys. */
export const missingFor = (context: DayContext, takers: StockTaker[]): Missing[][] =>
  shareForDay(context, takers).missing.map((m) => m.filter(({ foodId }) => !context.atHome.includes(foodId)));

type RecipeStock = { gramsMax: number; toBuy: (grams: number) => number };

/** How much of a dish the stock is enough for, and how many products more of it would need. */
export function recipeStock(recipe: Recipe, pantry: PantryItem[], { foods, atHome }: DayContext): RecipeStock {
  // One stock item may serve two ingredients, such as dry and cooked rice.
  const uses = new Map<string, { perGram: number; have: number }>();
  const dish = recipeFacts(recipe, foods).grams;
  for (const need of dish > 0 ? recipeNeeds(recipe, dish, dish) : []) {
    const food = foods.get(need.foodId);
    if (!food || isWater(food)) continue;
    const plan = planStock(food, need.grams, pantry, foods);
    const foodId = plan?.item.foodId ?? food.id;
    if (atHome.includes(foodId) || atHome.includes(food.id)) continue;
    const old = uses.get(foodId);
    uses.set(foodId, {
      perGram: (old?.perGram ?? 0) + (plan?.grams ?? need.grams) / dish,
      have: plan?.item.gramsLeft ?? 0,
    });
  }
  const all = [...uses.values()].filter((u) => u.perGram > 0);
  return {
    gramsMax: Math.min(...all.map((u) => u.have / u.perGram)),
    toBuy: (grams) => all.filter((u) => u.perGram * grams - u.have >= 1).length,
  };
}

/**
 * What can be bought: foods from the diary and those that ran out or are taken by other meals. The most frequent
 * first, as they are sold: raw or dry, not cooked.
 */
function usual({ data, foods }: DayContext, pantry: PantryItem[]): Food[] {
  const uncooked = new Map<string, Food>();
  for (const f of foods.values()) if (f.state === "raw" || f.state === "dry") uncooked.set(f.name, f);
  const times = new Map<Food, number>();
  for (const { foodId } of data.entries) {
    const food = foodId ? foods.get(foodId) : undefined;
    const sold = food?.state === "cooked" ? (uncooked.get(food.name) ?? food) : food;
    if (sold) times.set(sold, (times.get(sold) ?? 0) + 1);
  }
  for (const item of data.pantry) {
    const food = foods.get(item.foodId);
    if (food && !isRemoved(item) && !times.has(food)) times.set(food, 0);
  }
  const home = new Set(pantry.filter((i) => i.gramsLeft > 0).map((i) => foods.get(i.foodId)?.name));
  return [...times]
    .sort((a, b) => b[1] - a[1])
    .map(([food]) => food)
    .filter((f) => !isDish(f) && !isWater(f))
    .filter((f) => !home.has(f.name) && !planStock(f, 1, pantry, foods));
}

const MAX_USUAL = 20;

/** Foods the user may switch on and off: the stock, then the usual ones to buy. */
export function selectable(context: DayContext): { food: Food; on: boolean; home: boolean }[] {
  const { data, foods, choices, date } = context;
  const stocked = data.pantry.flatMap((item) => {
    const food = foods.get(item.foodId);
    if (!food || item.gramsLeft <= 0) return [];
    const expired = (daysToExpiry(item, date) ?? 0) < 0;
    return [{ food, on: choices[food.id] ?? !(expired || isIngredient(food)), home: true }];
  });
  const others = usual(context, data.pantry).slice(0, MAX_USUAL);
  return [...stocked, ...others.map((food) => ({ food, on: choices[food.id] ?? !isIngredient(food), home: false }))];
}

/** `shop` = also what is not at home or not enough of. */
export function sources(context: DayContext, pantry: PantryItem[], shop: boolean): Omit<SuggestInput, "target"> {
  const { data, foods, choices, date } = context;
  // Dates are taken from the whole stock: what is set aside does not change them.
  const days = new Map(data.pantry.map((i) => [i.foodId, daysToExpiry(i, date)]));
  const isExpired = (foodId: string) => (days.get(foodId) ?? 0) < 0;
  const isUrgent = (foodId: string) => !isExpired(foodId) && (days.get(foodId) ?? Infinity) <= SOON_DAYS;

  const stocked = pantry.flatMap((item) => {
    const food = foods.get(item.foodId);
    if (!food || item.gramsLeft <= 0 || !(choices[food.id] ?? !(isExpired(food.id) || isIngredient(food)))) return [];
    return [{ food, gramsLeft: item.gramsLeft, urgent: isUrgent(food.id), canBuy: shop }];
  });
  const recipes = data.recipes.flatMap((recipe) => {
    const { per100, servingGrams, missing } = recipeFacts(recipe, foods);
    const ids = recipe.items.map((i) => i.foodId);
    // A cooked dish is among the foods.
    if (missing > 0 || ids.length === 0 || ids.some(isExpired) || cookedItem(recipe.id, pantry, foods)) return [];
    const { gramsMax, toBuy } = recipeStock(recipe, pantry, context);
    return [{ recipe, per100, servingGrams, gramsMax, urgent: ids.some(isUrgent), ...(shop && { toBuy }) }];
  });
  const bought = shop
    ? usual(context, pantry)
        .filter((f) => choices[f.id] ?? !isIngredient(f))
        .map((food) => ({ food, gramsLeft: 0, urgent: false, canBuy: true }))
    : [];
  return { foods: [...stocked, ...bought], recipes };
}
