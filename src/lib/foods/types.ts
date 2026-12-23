import type { Macros } from "@/lib/nutrition";

/** Same meaning as the `foods` table in supabase/migrations. All nutrients are per 100 g. */
export type Food = Macros & {
  id: string;
  name: string;
  brand: string | null;
  barcode: string | null;
  fiber: number | null;
  sugar: number | null;
  salt: number | null;
  packageGrams: number | null;
  /** off = as in Open Food Facts, user = typed or corrected by the user. */
  source: "off" | "user";
  /** Code in the source database. */
  sourceRef: string | null;
  createdAt: string; // ISO
};

export type FoodInput = Omit<Food, "id" | "createdAt">;

/** What a database knows about a product. null = unknown, which is not the same as 0. */
export type FoodDraft = Omit<FoodInput, "name" | keyof Macros> & {
  name: string | null;
} & { [K in keyof Macros]: number | null };

export type BarcodeLookup = { status: "found"; food: FoodDraft } | { status: "not_found" };

export function isComplete(food: FoodDraft): food is FoodInput {
  return (
    food.name !== null && food.kcal !== null && food.protein !== null && food.fat !== null && food.carbs !== null
  );
}
