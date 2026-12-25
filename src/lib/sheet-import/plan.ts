import type { DiaryEntry } from "@/lib/diary/types";
import type { Food, FoodState } from "@/lib/foods/types";
import { stableId } from "@/lib/ids";
import { round2 } from "@/lib/numbers";
import { macrosForGrams, sumMacros, type Macros } from "@/lib/nutrition";
import type { Ingredient, Unit } from "./composition";
import { stems } from "./match";
import type { SheetMeal } from "./table";

const MACROS = ["kcal", "protein", "fat", "carbs"] as const;
const MAX_ENTRIES = 50; // per meal
/** Foods whose calories differ more than this from the sheet are not the foods that were eaten. */
const MAX_DIFFERENCE = 0.2;

/** The same food in several meals is linked once. */
export type Product = {
  key: string;
  name: string;
  state: FoodState | null;
  unit: Unit;
  mealCount: number;
};

export type ParsedMeal = SheetMeal & { ingredients: Ingredient[] };

/** What a product stands for. gramsPerUnit is 1 for weighed products. */
export type Link = { food: Food; gramsPerUnit: number };

export type PlannedMeal = {
  meal: ParsedMeal;
  /** null = saved as one total. */
  parts: { food: Food; grams: number; macros: Macros }[] | null;
  /** Why it is a total. */
  reason: { kind: "no_amount" } | { kind: "unknown"; names: string[] } | { kind: "mismatch"; kcal: number } | null;
};

/** Without a note the weight is raw or dry, so only cooked food is told apart. */
function productKey(i: Ingredient): string {
  return [[...stems(i.name)].sort().join(" "), i.state === "cooked" ? "cooked" : "", i.amount?.unit ?? ""].join("|");
}

const isWeighable = (meal: ParsedMeal) =>
  meal.ingredients.length > 0 &&
  meal.ingredients.length <= MAX_ENTRIES &&
  meal.ingredients.every((i) => i.amount !== null);

/** Products worth linking, the most frequent first. Meals without amounts stay totals anyway. */
export function listProducts(meals: ParsedMeal[]): Product[] {
  const products = new Map<string, Product>();
  for (const meal of meals.filter(isWeighable)) {
    const keys = new Set<string>();
    for (const i of meal.ingredients) {
      const key = productKey(i);
      if (keys.has(key)) continue;
      keys.add(key);
      const known = products.get(key);
      if (known) {
        known.mealCount++;
        known.state ??= i.state;
      } else products.set(key, { key, name: i.name, state: i.state, unit: i.amount!.unit, mealCount: 1 });
    }
  }
  return [...products.values()].sort((a, b) => b.mealCount - a.mealCount);
}

/**
 * Values per 100 g of a food nobody knows, from a meal where everything else is known:
 * the sheet's total minus the other foods. null = there is no such meal.
 */
export function estimateFromRest(
  key: string,
  meals: ParsedMeal[],
  links: Map<string, Link>,
): { date: string; per100: Macros } | null {
  let best: { date: string; per100: Macros; grams: number } | null = null;
  for (const meal of meals.filter(isWeighable)) {
    const others = meal.ingredients.filter((i) => productKey(i) !== key);
    const grams = meal.ingredients.reduce((sum, i) => (productKey(i) === key ? sum + i.amount!.value : sum), 0);
    // The larger the portion, the smaller the error.
    if (grams <= (best?.grams ?? 0) || others.some((i) => !links.has(productKey(i)))) continue;
    const eaten = sumMacros(
      others.map((i) => {
        const { food, gramsPerUnit } = links.get(productKey(i))!;
        return macrosForGrams(food, i.amount!.value * gramsPerUnit);
      }),
    );
    const rest = (m: keyof Macros) => Math.round((Math.max(0, meal.total[m] - eaten[m]) / grams) * 1000) / 10;
    const per100 = { kcal: rest("kcal"), protein: rest("protein"), fat: rest("fat"), carbs: rest("carbs") };
    if (per100.kcal > 0 && per100.kcal <= 900 && per100.protein + per100.fat + per100.carbs <= 100) {
      best = { date: meal.date, per100, grams };
    }
  }
  return best;
}

/** Splits the total between the parts in proportion to `weights`, to the cent. */
function share(total: number, weights: number[], fallback: number[]): number[] {
  const used = weights.some((w) => w > 0) ? weights : fallback;
  const sum = used.reduce((a, b) => a + b, 0);
  const shares = used.map((w) => round2((total * w) / sum));
  const largest = used.indexOf(Math.max(...used));
  shares[largest] = round2(shares[largest] + total - shares.reduce((a, b) => a + b, 0));
  return shares;
}

export function planMeal(meal: ParsedMeal, links: Map<string, Link>): PlannedMeal {
  if (!isWeighable(meal)) return { meal, parts: null, reason: { kind: "no_amount" } };

  const names: string[] = [];
  const parts = meal.ingredients.flatMap((i) => {
    const link = links.get(productKey(i));
    if (!link) {
      names.push(i.name);
      return [];
    }
    const grams = round2(i.amount!.value * link.gramsPerUnit);
    return [{ food: link.food, grams, macros: macrosForGrams(link.food, grams) }];
  });
  if (names.length > 0) return { meal, parts: null, reason: { kind: "unknown", names } };

  const { kcal } = sumMacros(parts.map((p) => p.macros));
  if (Math.abs(kcal - meal.total.kcal) > meal.total.kcal * MAX_DIFFERENCE) {
    return { meal, parts: null, reason: { kind: "mismatch", kcal } };
  }

  // The sheet is right about the meal, so the parts are adjusted to add up to it.
  const grams = parts.map((p) => p.grams);
  const shares = Object.fromEntries(
    MACROS.map((m) => [
      m,
      share(
        meal.total[m],
        parts.map((p) => p.macros[m]),
        grams,
      ),
    ]),
  ) as Record<(typeof MACROS)[number], number[]>;
  return {
    meal,
    parts: parts.map((p, i) => ({
      ...p,
      macros: { kcal: shares.kcal[i], protein: shares.protein[i], fat: shares.fat[i], carbs: shares.carbs[i] },
    })),
    reason: null,
  };
}

const entryId = (ownerId: string | null, mealKey: string, index: number) =>
  stableId(`sheet|${ownerId ?? ""}|${mealKey}|${index}`);

export function findImported(meals: SheetMeal[], entries: DiaryEntry[], ownerId: string | null): Set<string> {
  const ids = new Set(entries.map((e) => e.id));
  return new Set(
    meals.flatMap(({ key }) =>
      Array.from({ length: MAX_ENTRIES }, (_, i) => entryId(ownerId, key, i)).some((id) => ids.has(id)) ? [key] : [],
    ),
  );
}

/** `order` is the place of the meal in the day. */
export function toEntries(planned: PlannedMeal, mealId: string, order: number, ownerId: string | null): DiaryEntry[] {
  const { meal, parts } = planned;
  // Entries are listed by the time they were created: keep the order of the sheet.
  const start = new Date(`${meal.date}T08:00:00`).getTime() + order * 60_000;
  const common = (index: number) => ({
    id: entryId(ownerId, meal.key, index),
    date: meal.date,
    mealId,
    sourceText: [meal.label, meal.composition].filter(Boolean).join(": "),
    createdAt: new Date(start + index * 1000).toISOString(),
  });
  if (!parts) return [{ ...common(0), ...meal.total, note: meal.composition || null }];
  return parts.map(({ food, grams, macros }, i) => ({
    ...common(i),
    ...macros,
    note: food.name,
    foodId: food.id,
    grams,
    ...(food.state && { state: food.state }),
  }));
}
