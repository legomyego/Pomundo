import { addMonths, toDateKey } from "@/lib/dates";
import type { FoodIndex } from "@/lib/foods/all-foods";
import { isCorrectionOf, isDish, isWater } from "@/lib/foods/kinds";
import type { Food } from "@/lib/foods/types";
import { memoLast } from "@/lib/memo";
import type { Recipe } from "@/lib/recipes/types";
import type { AppData } from "@/lib/store/data";
import { latestPrices, purchases } from "./purchases";
import type { PantryMove } from "./types";

// Money. Everything is counted from the prices written down with purchases, nothing is stored.

type Data = Pick<AppData, "pantry" | "moves">;

/** Cents per gram of a food by its latest purchase, null = no price. */
export type Prices = (food: Food) => number | null;

/** The food may be out of stock by now. Dry and cooked weights are converted by calories, as in planStock(). */
const buildPrices = memoLast((pantry: Data["pantry"], moves: Data["moves"], foods: FoodIndex): Prices => {
  const latest = latestPrices(moves);
  const byId = new Map<string, number>();
  const byBarcode = new Map<string, number>();
  const bought: { food: Food; price: number }[] = [];
  const byName = new Map<string, { price: number; kcal: number }>();
  for (const item of pantry) {
    const price = latest.get(item.id);
    const food = foods.get(item.foodId);
    if (price === undefined || !food) continue;
    byId.set(food.id, price);
    bought.push({ food, price });
    if (food.barcode) byBarcode.set(food.barcode, price);
    if (food.state && food.kcal > 0) byName.set(`${food.state}|${food.name}`, { price, kcal: food.kcal });
  }
  return (food) => {
    const own =
      byId.get(food.id) ??
      (food.barcode ? byBarcode.get(food.barcode) : undefined) ??
      bought.find((b) => isCorrectionOf(b.food, food))?.price;
    if (own !== undefined) return own;
    if (food.state !== "dry" && food.state !== "cooked") return null;
    const other = byName.get(`${food.state === "dry" ? "cooked" : "dry"}|${food.name}`);
    return other ? (other.price * food.kcal) / other.kcal : null;
  };
});

export const priceList = ({ pantry, moves }: Data, foods: FoodIndex): Prices => buildPrices(pantry, moves, foods);

export type DishCost = {
  cents: number;
  /** Names of the products without a price: the real cost is higher. */
  unpriced: string[];
};

/** Cost of one serving. null = none of the products has a price. */
export function servingCost(
  recipe: Pick<Recipe, "items" | "servings">,
  prices: Prices,
  foods: FoodIndex,
): DishCost | null {
  let cents = 0;
  let known = false;
  const unpriced = new Set<string>();
  for (const { foodId, grams } of recipe.items) {
    const food = foods.get(foodId);
    if (!food || isWater(food)) continue;
    const price = prices(food);
    if (price === null) unpriced.add(food.name);
    else {
      known = true;
      cents += price * grams;
    }
  }
  return known ? { cents: cents / recipe.servings, unpriced: [...unpriced] } : null;
}

/** "Rich in protein" on a label in the EU means at least this share of the calories (Regulation 1924/2006). */
const PROTEIN_SHARE = 0.2;

export type ProteinPrice = { food: Food; centsPerKg: number; centsPer100Protein: number };

/** Bought foods rich in protein, the cheapest protein first. */
export function proteinPrices({ pantry, moves }: Data, foods: FoodIndex): ProteinPrice[] {
  const latest = latestPrices(moves);
  return pantry
    .flatMap((item) => {
      const price = latest.get(item.id);
      const food = foods.get(item.foodId);
      if (!price || !food || food.kcal <= 0 || (food.protein * 4) / food.kcal < PROTEIN_SHARE) return [];
      return [{ food, centsPerKg: price * 1000, centsPer100Protein: (price * 10_000) / food.protein }];
    })
    .sort((a, b) => a.centsPer100Protein - b.centsPer100Protein);
}

/** The month as its first day, like addMonths() in lib/dates. */
export const monthOf = (date: Date): string => addMonths(toDateKey(date), 0);

export type MonthSpending = {
  cents: number;
  /** Where the money went, the most expensive first. */
  items: { itemId: string; food: Food | null; cents: number }[];
  /** Purchases without a price, which are not in the sum. */
  unpriced: number;
};

/** What was spent on food, by month. Months without purchases are missing. */
export function spendingByMonth({ pantry, moves }: Data, foods: FoodIndex): Map<string, MonthSpending> {
  const foodOf = new Map(pantry.map((i) => [i.id, foods.get(i.foodId) ?? null]));
  const months = new Map<string, PantryMove[]>();
  for (const m of purchases(moves)) {
    const food = foodOf.get(m.itemId);
    if (food && isDish(food)) continue; // Cooked: its products were paid for when they were bought.
    const month = monthOf(new Date(m.createdAt));
    const list = months.get(month);
    if (list) list.push(m);
    else months.set(month, [m]);
  }
  return new Map(
    [...months].map(([month, list]) => {
      const cents = new Map<string, number>();
      for (const m of list) {
        if (m.priceCents !== null) cents.set(m.itemId, (cents.get(m.itemId) ?? 0) + m.priceCents);
      }
      return [
        month,
        {
          cents: [...cents.values()].reduce((sum, c) => sum + c, 0),
          items: [...cents]
            .map(([itemId, c]) => ({ itemId, food: foodOf.get(itemId) ?? null, cents: c }))
            .sort((a, b) => b.cents - a.cents),
          unpriced: list.filter((m) => m.priceCents === null).length,
        },
      ];
    }),
  );
}
