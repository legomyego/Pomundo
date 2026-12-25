import type { Macros } from "@/lib/nutrition";

/** What was on the scales: raw, dry or cooked food. The same words as food_state in the database. */
export const FOOD_STATES = ["raw", "dry", "cooked"] as const;
export type FoodState = (typeof FOOD_STATES)[number];

/** Same meaning as the `foods` table in supabase/migrations. All nutrients are per 100 g. */
export type Food = Macros & {
  id: string;
  name: string;
  brand: string | null;
  barcode: string | null;
  /** The weight the values are for. null or missing = there is only one way to weigh it. */
  state?: FoodState | null;
  fiber: number | null;
  sugar: number | null;
  salt: number | null;
  packageGrams: number | null;
  /** Weight of one piece, such as an egg. */
  pieceGrams?: number | null;
  /** off = as in Open Food Facts, usda = shared base food or КБЖУ taken from one, user = typed or corrected by the user. */
  source: "off" | "usda" | "user";
  /** Code in the source database. */
  sourceRef: string | null;
  createdAt: string; // ISO
};

/** A shared food. `terms` are other words to find it by. */
export type CatalogFood = Food & { terms: string | null };

export type FoodInput = Omit<Food, "id" | "createdAt">;

/** What a database knows about a product. null = unknown, which is not the same as 0. */
export type FoodDraft = Omit<FoodInput, "name" | keyof Macros> & {
  name: string | null;
} & { [K in keyof Macros]: number | null };

export function emptyDraft(barcode: string | null): FoodDraft {
  return {
    name: null,
    brand: null,
    barcode,
    kcal: null,
    protein: null,
    fat: null,
    carbs: null,
    fiber: null,
    sugar: null,
    salt: null,
    packageGrams: null,
    source: "user",
    sourceRef: null,
  };
}

export type BarcodeLookup = { status: "found"; food: FoodDraft } | { status: "not_found" };

export function isComplete(food: FoodDraft): food is FoodInput {
  return (
    food.name !== null && food.kcal !== null && food.protein !== null && food.fat !== null && food.carbs !== null
  );
}
