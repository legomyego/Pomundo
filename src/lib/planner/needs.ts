import type { FoodIndex } from "@/lib/foods/all-foods";
import { isDish, isWater } from "@/lib/foods/kinds";
import { round2 } from "@/lib/numbers";
import { freeStock } from "@/lib/pantry/reserve";
import { cookedItem, cookedRatio, planStock, recipeNeeds } from "@/lib/pantry/stock";
import { recipeFacts } from "@/lib/recipes/calc";
import type { AppData } from "@/lib/store/data";
import type { PlannedMeal } from "./types";

export type PlanNeed = { grams: number; dishes: string[] };
export type PlanNeeds = ReadonlyMap<string, PlanNeed>;

export const NO_NEEDS: PlanNeeds = new Map();

type Data = Pick<AppData, "planned" | "pantry" | "reservations" | "recipes">;

/** `grams` is what has to be cooked: less than planned when a part of the dish is ready. */
function products({ foodId, recipeId, buy }: PlannedMeal, grams: number, recipes: AppData["recipes"], foods: FoodIndex) {
  if (foodId) return [{ foodId, grams }];
  const recipe = recipes.find((r) => r.id === recipeId);
  const whole = recipe ? recipeFacts(recipe, foods).grams : 0;
  return recipe && whole > 0 ? recipeNeeds(recipe, whole, buy === "dish" ? whole : grams) : [];
}

/** What has to be bought for the plan from today on, by food. Earlier days take the stock first. */
export function plannedNeeds(data: Data, foods: FoodIndex, today: string): PlanNeeds {
  const planned = data.planned
    .filter((p) => !p.eaten && p.buy !== "none" && p.date >= today)
    .sort((a, b) => a.date.localeCompare(b.date) || a.createdAt.localeCompare(b.createdAt));
  if (planned.length === 0) return NO_NEEDS;

  // What is set aside for a planned dish is there for it; the rest that is set aside is not.
  const dishes = new Set(planned.map((p) => p.recipeId));
  let pantry = freeStock({ ...data, reservations: data.reservations.filter((r) => !dishes.has(r.recipeId)) });

  const needs = new Map<string, PlanNeed>();
  const take = (id: string, grams: number) => {
    pantry = pantry.map((i) => (i.id === id ? { ...i, gramsLeft: round2(i.gramsLeft - grams) } : i));
  };
  for (const item of planned) {
    const cooked = item.recipeId ? cookedItem(item.recipeId, pantry, foods) : null;
    const recipe = cooked && data.recipes.find((r) => r.id === item.recipeId);
    // Grams of the plan are by the recipe, grams of the stock are of the dish as it was weighed.
    const ratio = recipe ? cookedRatio(recipe, recipeFacts(recipe, foods).grams, cooked, foods) : 1;
    const ready = cooked ? Math.min(cooked.gramsLeft / ratio, item.grams) : 0;
    if (cooked) take(cooked.id, ready * ratio);
    if (item.grams - ready < 1) continue;
    for (const need of products(item, item.grams - ready, data.recipes, foods)) {
      const food = foods.get(need.foodId);
      if (food && (isWater(food) || isDish(food))) continue;
      const plan = food ? planStock(food, need.grams, pantry, foods) : null;
      // The stock may be of the dry product when the recipe has the cooked one.
      const grams = plan?.grams ?? need.grams;
      const taken = plan ? Math.min(grams, plan.item.gramsLeft) : 0;
      if (plan) take(plan.item.id, taken);
      const missing = grams - taken;
      if (missing < 1) continue;
      const foodId = plan?.item.foodId ?? need.foodId;
      const old = needs.get(foodId) ?? { grams: 0, dishes: [] };
      needs.set(foodId, { grams: old.grams + missing, dishes: [...new Set([...old.dishes, item.name])] });
    }
  }
  return new Map([...needs].map(([id, n]) => [id, { ...n, grams: Math.ceil(n.grams) }]));
}
