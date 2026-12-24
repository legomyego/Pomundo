export type RecipeItem = { foodId: string; grams: number };

/** Same meaning as `recipes` and `recipe_items` in supabase/migrations. */
export type Recipe = {
  id: string;
  name: string;
  servings: number;
  /** Weight of the whole cooked dish. null = the sum of the ingredients. */
  totalGrams: number | null;
  notes: string | null;
  items: RecipeItem[];
  createdAt: string; // ISO
};

export type RecipeInput = Omit<Recipe, "id" | "createdAt">;
