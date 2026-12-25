import { isLow, pricePerGram } from "@/lib/pantry/stock";
import type { PantryItem } from "@/lib/pantry/types";
import { NO_NEEDS, type PlanNeeds } from "@/lib/planner/needs";
import type { AppData } from "@/lib/store/data";
import type { ShoppingItem } from "./types";

/**
 * A line to buy. Foods that run low or are missing for the plan are not stored: they are on the list exactly
 * as long as they are needed.
 */
export type ShoppingLine = {
  key: string;
  foodId: string | null;
  text: string | null;
  /** How much to buy, null = not said. */
  grams: number | null;
  /** The line the user added, null = the food runs low or the plan needs it. */
  own: ShoppingItem | null;
  stock: PantryItem | null;
  /** Planned dishes it is for. */
  dishes: string[];
  low: boolean;
  /** By the price of the latest purchase. */
  costCents: number | null;
};

type Data = Pick<AppData, "shopping" | "pantry" | "moves">;

/** `skipped` = the plan needs it, but the user has it at home, so running low is no reason to buy it either. */
export function linesToBuy(
  { shopping, pantry, moves }: Data,
  needs: PlanNeeds = NO_NEEDS,
  skipped: string[] = [],
): ShoppingLine[] {
  const open = shopping.filter((s) => !s.done);
  const listed = new Set(open.map((s) => s.foodId));
  const line = (own: ShoppingItem | null, stock: PantryItem | null, plannedId?: string): ShoppingLine => {
    const foodId = own ? own.foodId : (stock?.foodId ?? plannedId ?? null);
    const need = foodId ? needs.get(foodId) : undefined;
    const low = stock !== null && isLow(stock);
    // A package is what is bought when the food runs low, but not when only the plan needs some of it.
    const usual = own?.grams ?? (low || !need ? stock?.packageGrams : null) ?? null;
    const grams = need ? Math.max(usual ?? 0, need.grams) : usual;
    const price = stock && pricePerGram(stock.id, moves);
    return {
      key: own?.id ?? stock?.id ?? `plan-${plannedId}`,
      foodId,
      text: own?.text ?? null,
      grams,
      own,
      stock,
      dishes: need?.dishes ?? [],
      low,
      costCents: price !== null && grams !== null ? Math.round(price * grams) : null,
    };
  };
  const stocked = new Set(pantry.map((i) => i.foodId));
  return [
    ...pantry
      .filter((i) => (isLow(i) || needs.has(i.foodId)) && !listed.has(i.foodId) && !skipped.includes(i.foodId))
      .map((i) => line(null, i)),
    ...[...needs.keys()].filter((id) => !stocked.has(id) && !listed.has(id)).map((id) => line(null, null, id)),
    ...open.map((s) => line(s, pantry.find((i) => i.foodId === s.foodId) ?? null)),
  ];
}
