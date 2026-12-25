import type { AppData } from "@/lib/store/data";
import type { Recipe } from "./types";

/** A dish of the user, or one a trainer put into the plan. */
export function findRecipe(
  { recipes, planRecipes }: Pick<AppData, "recipes" | "planRecipes">,
  id: string | null | undefined,
): Recipe | null {
  if (!id) return null;
  const same = (r: Recipe) => r.id === id;
  return recipes.find(same) ?? planRecipes.find(same) ?? null;
}

export const byName = (a: Recipe, b: Recipe) => a.name.localeCompare(b.name);
