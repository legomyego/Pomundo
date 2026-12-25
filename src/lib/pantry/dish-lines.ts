import type { FoodIndex } from "@/lib/foods/all-foods";
import { isWater } from "@/lib/foods/kinds";
import { round2 } from "@/lib/numbers";
import { recipeFacts } from "@/lib/recipes/calc";
import type { Recipe } from "@/lib/recipes/types";
import { planStock, recipeNeeds } from "./stock";
import type { PantryItem } from "./types";

export type DishLine = {
  /** Of the stock item, or of the recipe when there is none. */
  foodId: string;
  /** As in the recipe, null = its data is not loaded. */
  name: string | null;
  itemId: string | null;
  /** In the weight the stock is kept in: it may be of the dry product when the recipe has the cooked one. */
  grams: number;
  taken: number;
  missing: number;
};

/** What each ingredient of so many servings takes out of the stock, and what it lacks. */
export function dishLines(recipe: Recipe, servings: number, stock: PantryItem[], foods: FoodIndex): DishLine[] {
  const facts = recipeFacts(recipe, foods);
  if (servings <= 0 || facts.grams <= 0) return [];
  return recipeNeeds(recipe, facts.grams, facts.servingGrams * servings).map((need) => {
    const food = foods.get(need.foodId);
    const plan = food ? planStock(food, need.grams, stock, foods) : null;
    const grams = plan?.grams ?? need.grams;
    const taken = Math.min(plan?.item.gramsLeft ?? 0, grams);
    return {
      foodId: plan?.item.foodId ?? need.foodId,
      name: food?.name ?? null,
      itemId: plan?.item.id ?? null,
      grams,
      taken,
      missing: food && isWater(food) ? 0 : round2(grams - taken),
    };
  });
}
