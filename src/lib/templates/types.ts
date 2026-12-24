import type { DiaryEntry } from "@/lib/diary/types";

/** What of a diary entry can be written once more. */
export type TemplateItem = Pick<
  DiaryEntry,
  "mealId" | "note" | "foodId" | "recipeId" | "grams" | "state" | "kcal" | "protein" | "fat" | "carbs"
>;

/** A meal or a whole day to be added again with one tap. */
export type MealTemplate = {
  id: string;
  kind: "meal" | "day";
  name: string;
  items: TemplateItem[];
  createdAt: string; // ISO
};
