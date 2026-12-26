import type { StockUse } from "@/lib/diary/types";
import type { FoodIndex } from "@/lib/foods/all-foods";
import { dishRef, isCorrectionOf } from "@/lib/foods/kinds";
import type { Food } from "@/lib/foods/types";
import { MAX_STOCK_GRAMS } from "@/lib/max-amounts";
import { round2 } from "@/lib/numbers";
import type { Recipe } from "@/lib/recipes/types";
import { latestPrices } from "./purchases";
import type { PantryItem, PantryMove } from "./types";

const LOW_SHARE = 0.2; // of the package
const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Stands for "there is some, nobody knows how much", such as an opened jar of honey. An amount nobody can type, so
 * that everything that compares it, the reminders in the database included, sees a food that is at home and does not
 * run low. Several of them added up, when families join, still fit into the column.
 */
export const UNKNOWN_GRAMS = 2 * MAX_STOCK_GRAMS;

/** The food is at home, but not how much of it. Eating takes nothing off such an item. */
export const isUnknownAmount = (item: Pick<PantryItem, "gramsLeft">) => item.gramsLeft > MAX_STOCK_GRAMS;

/** What is left of the package, from 0 to 1. null = the remainder or the weight of the package is not known. */
export function shareLeft(item: PantryItem): number | null {
  if (item.gramsLeft <= 0) return 0;
  return item.packageGrams && !isUnknownAmount(item) ? Math.min(item.gramsLeft / item.packageGrams, 1) : null;
}

/** Grams at which it is time to buy more. null = the user does not want to be reminded. */
export function lowThreshold(item: PantryItem): number | null {
  if (item.lowThresholdGrams === 0) return null;
  return item.lowThresholdGrams ?? round2((item.packageGrams ?? 0) * LOW_SHARE);
}

export function isLow(item: PantryItem): boolean {
  const threshold = lowThreshold(item);
  return threshold !== null && item.gramsLeft <= threshold;
}

/** An empty item nobody wants to be reminded of is as good as deleted; its history stays. */
export function isRemoved(item: PantryItem): boolean {
  return item.gramsLeft === 0 && item.lowThresholdGrams === 0;
}

/** remove() leaves no package, unlike "never remind" chosen for a food that is still used. */
export const wasTakenOff = (item: PantryItem) => item.lowThresholdGrams === 0 && item.packageGrams === null;

/** Cents per gram in the latest purchase with a price. */
export function pricePerGram(itemId: string, moves: PantryMove[]): number | null {
  return latestPrices(moves.filter((m) => m.itemId === itemId)).get(itemId) ?? null;
}

/** For how many days the rest will last at the pace of the last four weeks. null = too early to say. */
export function daysLeft(item: PantryItem, moves: PantryMove[], now: number): number | null {
  if (isUnknownAmount(item)) return null;
  const eaten = moves.filter(
    (m) => m.itemId === item.id && m.reason === "eaten" && now - Date.parse(m.createdAt) < 28 * DAY_MS,
  );
  if (eaten.length < 3) return null;
  const days = (now - Math.min(...eaten.map((m) => Date.parse(m.createdAt)))) / DAY_MS;
  if (days < 7) return null;
  const perDay = -eaten.reduce((sum, m) => sum + m.deltaGrams, 0) / days;
  return perDay > 0 ? Math.floor(item.gramsLeft / perDay) : null;
}

/** What to take from the stock when `grams` of a food are eaten. */
export type StockPlan = {
  item: PantryItem;
  /** Needed, in the weight the stock is kept in. It may be more than there is. */
  grams: number;
  /** The stock is of the dry product and the cooked one was eaten, or the other way round. */
  converted: Food | null;
};

/**
 * Cooking pasta or cereal in water adds weight but no calories, so dry and cooked weights
 * are converted by calories. Meat loses fat and juice, so raw and cooked are not converted.
 */
export function planStock(food: Food, grams: number, pantry: PantryItem[], foods: FoodIndex): StockPlan | null {
  const own =
    pantry.find((i) => i.foodId === food.id && i.gramsLeft > 0) ??
    // The same product saved by somebody else in the family.
    (food.barcode ? pantry.find((i) => i.gramsLeft > 0 && foods.get(i.foodId)?.barcode === food.barcode) : undefined) ??
    // Bought before its data was corrected, or the other way round.
    pantry.find((i) => i.gramsLeft > 0 && isCorrectionOf(foods.get(i.foodId), food));
  if (own) return { item: own, grams, converted: null };
  if (food.state !== "dry" && food.state !== "cooked") return null;
  const other = food.state === "dry" ? "cooked" : "dry";
  for (const item of pantry) {
    const stocked = foods.get(item.foodId);
    if (item.gramsLeft > 0 && stocked?.state === other && stocked.name === food.name && stocked.kcal > 0) {
      return { item, grams: round2((grams * food.kcal) / stocked.kcal), converted: stocked };
    }
  }
  return null;
}

/** How much of each ingredient went into `grams` of the dish. */
export function recipeNeeds(recipe: Recipe, dishGrams: number, grams: number): { foodId: string; grams: number }[] {
  const needed = new Map<string, number>();
  for (const i of recipe.items) needed.set(i.foodId, (needed.get(i.foodId) ?? 0) + i.grams);
  return [...needed].map(([foodId, whole]) => ({ foodId, grams: round2((whole * grams) / dishGrams) }));
}

/** The dish itself, cooked earlier and not eaten up yet. */
export function cookedItem(recipeId: string, pantry: PantryItem[], foods: FoodIndex): PantryItem | null {
  const ref = dishRef(recipeId);
  return pantry.find((i) => i.gramsLeft > 0 && foods.get(i.foodId)?.sourceRef === ref) ?? null;
}

/**
 * Grams of the cooked dish in a gram of the recipe. The dish was weighed after cooking, so a serving of it
 * weighs more or less than a serving by the recipe.
 */
export function cookedRatio(recipe: Recipe, dishGrams: number, item: PantryItem, foods: FoodIndex): number {
  const serving = foods.get(item.foodId)?.pieceGrams;
  return serving && dishGrams > 0 ? (serving * recipe.servings) / dishGrams : 1;
}

/** What to take when `grams` of the dish are eaten: the dish as far as it goes, then its ingredients. */
export function planRecipeStock(
  recipe: Recipe,
  dishGrams: number,
  grams: number,
  pantry: PantryItem[],
  foods: FoodIndex,
): StockPlan[] {
  const item = cookedItem(recipe.id, pantry, foods);
  if (!item) return planIngredients(recipe, dishGrams, grams, pantry, foods);
  const ratio = cookedRatio(recipe, dishGrams, item, foods);
  const needed = round2(grams * ratio);
  // More was eaten than what was left of the cooked dish: the rest was made of the products.
  const fresh = (needed - item.gramsLeft) / ratio;
  const products = fresh >= 1 ? planIngredients(recipe, dishGrams, fresh, pantry, foods) : [];
  return [{ item, grams: products.length > 0 ? item.gramsLeft : needed, converted: null }, ...products];
}

/** The part of the ingredients that went into `grams` of the dish. What is not in stock is left out. */
export function planIngredients(
  recipe: Recipe,
  dishGrams: number,
  grams: number,
  pantry: PantryItem[],
  foods: FoodIndex,
): StockPlan[] {
  return recipeNeeds(recipe, dishGrams, grams).flatMap((need) => {
    const food = foods.get(need.foodId);
    const plan = food && planStock(food, need.grams, pantry, foods);
    return plan ? [plan] : [];
  });
}

/** One use per stock item, never more than there is: dry and cooked rice may come from the same package. */
export function toStockUse(plans: StockPlan[]): StockUse[] {
  const needed = new Map<PantryItem, number>();
  for (const { item, grams } of plans) needed.set(item, (needed.get(item) ?? 0) + grams);
  return [...needed]
    .map(([item, grams]) => ({ itemId: item.id, grams: Math.min(round2(grams), item.gramsLeft) }))
    .filter((u) => u.grams > 0);
}
