"use client";

import type { FoodIndex } from "@/lib/foods/all-foods";
import type { Food } from "@/lib/foods/types";
import type { Macros } from "@/lib/nutrition";
import { planRecipeStock, planStock, toStockUse } from "@/lib/pantry/stock";
import { recipeFacts } from "@/lib/recipes/calc";
import type { Recipe } from "@/lib/recipes/types";
import { getData } from "@/lib/store/store";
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
