import type { Macros, Meal } from "@/lib/nutrition";

/** A meal slot the user owns: can be renamed, reordered, added and deleted. */
export type MealSlot = {
  id: string;
  /** Default slots keep their translation key until renamed. */
  key: Meal | null;
  /** Custom name; null = use the translated default for `key`. */
  name: string | null;
};

/** For now only quick entries (totals typed by hand). Food/recipe entries come with the food database. */
export type DiaryEntry = Macros & {
  id: string;
  date: string; // YYYY-MM-DD, local
  mealId: string;
  note: string | null;
  createdAt: string; // ISO
};

export type DiaryState = {
  version: 1;
  meals: MealSlot[];
  entries: DiaryEntry[];
};
