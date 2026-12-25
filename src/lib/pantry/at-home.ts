import type { FoodIndex } from "@/lib/foods/all-foods";
import { isCorrectionOf, isDish, isWater } from "@/lib/foods/kinds";
import type { Food, FoodInput } from "@/lib/foods/types";
import { round2 } from "@/lib/numbers";
import type { AppData } from "@/lib/store/data";
import { wasTakenOff } from "./stock";
import type { PantryItem } from "./types";

// Foods the user cooks with or eats, but never put into the stock. They are not stored: "not at home" is worked
// out from the recipes, the diary and the plan, so such foods never count as running low.

/** A product that was just scanned has no id yet. */
type AnyFood = FoodInput & { id?: string };

/** One product on the shelf: raw, dry and cooked weights of a food are the same thing at home. */
function isSameProduct(a: Food, b: AnyFood): boolean {
  return (
    a.id === b.id ||
    (a.barcode !== null && a.barcode === b.barcode) ||
    isCorrectionOf(a, b) ||
    Boolean(a.state && b.state && a.name === b.name)
  );
}

/** The food as it lies at home: rice is kept dry and meat raw, whatever the recipe has. */
export function asKept<T extends AnyFood>(food: T, foods: FoodIndex): T | Food {
  if (food.state !== "cooked") return food;
  for (const f of foods.values()) if (f.name === food.name && (f.state === "dry" || f.state === "raw")) return f;
  return food;
}

/** Whether it makes sense to ask if there is some at home. */
export function isUnknownAtHome(food: AnyFood, pantry: PantryItem[], foods: FoodIndex): boolean {
  if (isWater(food) || isDish(food)) return false;
  return !pantry.some((i) => {
    const stocked = i.gramsLeft > 0 ? foods.get(i.foodId) : undefined;
    return stocked !== undefined && isSameProduct(stocked, food);
  });
}

/** The weight of `grams` of a food in the state it is kept in. null = unknown: meat loses fat and juice. */
export function keptGrams(food: AnyFood, kept: AnyFood, grams: number): number | null {
  if (food.state === kept.state) return grams;
  return kept.state === "dry" && kept.kcal > 0 ? (grams * food.kcal) / kept.kcal : null;
}

/** What is probably at home when a recipe takes `needed` grams: whole packages, otherwise just enough for it. */
export function homeGuess(kept: AnyFood, needed: number | null): number | null {
  const { packageGrams } = kept;
  if (!packageGrams) return needed && Math.ceil(needed);
  return round2(packageGrams * Math.max(1, Math.ceil((needed ?? 0) / packageGrams)));
}

/** What is probably left of the package after `eaten` grams. null = nobody knows. */
export function leftGuess(kept: AnyFood, eaten: number | null): number | null {
  const left = round2((kept.packageGrams ?? 0) - (eaten ?? 0));
  return left > 0 ? left : null;
}

type Data = Pick<AppData, "recipes" | "entries" | "planned" | "pantry">;

/** Foods of the recipes, and of the diary and the plan since `since`, that the stock does not have. */
export function absentFoods({ recipes, entries, planned, pantry }: Data, foods: FoodIndex, since: string): Food[] {
  // Run out and never to be reminded of: it is not at home either, and the stock does not show it.
  const silent = pantry.filter((i) => i.gramsLeft === 0 && i.lowThresholdGrams === 0 && !wasTakenOff(i));
  const known = pantry.filter((i) => !silent.includes(i)).flatMap((i) => foods.get(i.foodId) ?? []);
  const ids = new Set<string | null | undefined>([
    ...silent.map((i) => i.foodId),
    ...recipes.flatMap((r) => r.items.map((i) => i.foodId)),
    ...[...entries, ...planned].filter((e) => e.date >= since).map((e) => e.foodId),
  ]);
  const absent: Food[] = [];
  for (const id of ids) {
    const found = id ? foods.get(id) : undefined;
    if (!found || isWater(found) || isDish(found)) continue;
    const food = asKept(found, foods);
    if (![...known, ...absent].some((f) => isSameProduct(f, food))) absent.push(food);
  }
  return absent.sort((a, b) => a.name.localeCompare(b.name));
}

/** A food to ask about, as it is kept at home. grams = what is suggested, null = unknown. */
export type HomeRow = { food: Food; grams: number | null };

/** Products of one recipe that the stock does not have, each of them once. */
export function homeRows(items: { food: Food; grams: number }[], pantry: PantryItem[], foods: FoodIndex): HomeRow[] {
  const needed = new Map<string, HomeRow>();
  for (const { food, grams } of items) {
    if (!isUnknownAtHome(food, pantry, foods)) continue;
    const kept = asKept(food, foods);
    const more = keptGrams(food, kept, grams);
    const old = needed.get(kept.id);
    needed.set(kept.id, { food: kept, grams: more === null ? (old?.grams ?? null) : (old?.grams ?? 0) + more });
  }
  return [...needed.values()].map((row) => ({ ...row, grams: homeGuess(row.food, row.grams) }));
}
