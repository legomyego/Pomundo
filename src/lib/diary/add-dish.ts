"use client";

import type { FoodIndex } from "@/lib/foods/all-foods";
import type { Food } from "@/lib/foods/types";
import type { Macros } from "@/lib/nutrition";
import { planRecipeStock, planStock, toStockUse } from "@/lib/pantry/stock";
import { recipeFacts } from "@/lib/recipes/calc";
import { findRecipe } from "@/lib/recipes/find";
import type { Recipe } from "@/lib/recipes/types";
import { batch, getData } from "@/lib/store/store";
import { diaryActions } from "./local-store";

type Dish = {
  date: string;
  mealId: string;
  name: string;
  food: Food | null;
  recipe: Recipe | null;
  grams: number;
  macros: Macros;
};

/** Adds a food or a dish to the diary and takes what is at home out of the stock. Returns the id of the entry. */
export function addDish({ date, mealId, name, food, recipe, grams, macros }: Dish, foods: FoodIndex): string {
  const { pantry } = getData();
  const plans = recipe
    ? planRecipeStock(recipe, recipeFacts(recipe, foods).grams, grams, pantry, foods)
    : [food && planStock(food, grams, pantry, foods)].filter((p) => p !== null);
  return diaryActions.addEntry({
    ...macros,
    date,
    mealId,
    note: name,
    ...(recipe ? { recipeId: recipe.id } : food ? { foodId: food.id } : {}),
    grams,
    ...(food?.state && { state: food.state }),
    fromStock: toStockUse(plans),
  });
}

/** Several at once. Each one sees what the ones before it left in the stock. */
export const addDishes = (dishes: Dish[], foods: FoodIndex): string[] =>
  batch(() => dishes.map((dish) => addDish(dish, foods)));

type PlanLine = Macros & {
  date: string;
  name: string;
  foodId: string | null;
  recipeId: string | null;
  grams: number | null;
};

/** Puts a line of a plan into the diary, with the КБЖУ it was planned with. */
export function addPlanned(line: PlanLine, mealId: string, foods: FoodIndex): void {
  const { date, name, grams, kcal, protein, fat, carbs } = line;
  const macros = { kcal, protein, fat, carbs };
  const recipe = findRecipe(getData(), line.recipeId);
  const food = line.foodId ? (foods.get(line.foodId) ?? null) : null;
  if (grams !== null && (food || recipe)) addDish({ date, mealId, name, food, recipe, grams, macros }, foods);
  else diaryActions.addEntry({ ...macros, date, mealId, note: name });
}
