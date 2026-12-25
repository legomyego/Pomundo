import { round2 } from "@/lib/numbers";

export type Macros = {
  kcal: number;
  protein: number;
  fat: number;
  carbs: number;
};

/** Meals of a new diary. */
export const DEFAULT_MEALS = ["breakfast", "lunch", "dinner"] as const;
/** Meals with a translated name. The snack was a default too, and older diaries still have it. */
export const MEALS = [...DEFAULT_MEALS, "snack"] as const;
export type Meal = (typeof MEALS)[number];

// Used when the profile in Supabase has no targets (profiles.*_target) or is not loaded yet.
export const DEFAULT_TARGETS: Macros = { kcal: 2190, protein: 170, fat: 65, carbs: 230 };

export const ZERO: Macros = { kcal: 0, protein: 0, fat: 0, carbs: 0 };

export function sumMacros(items: Macros[]): Macros {
  return items.reduce(
    (acc, m) => ({
      kcal: acc.kcal + m.kcal,
      protein: acc.protein + m.protein,
      fat: acc.fat + m.fat,
      carbs: acc.carbs + m.carbs,
    }),
    ZERO,
  );
}

/** Positive = over target, negative = under target. */
export function deviation(eaten: Macros, target: Macros): Macros {
  return {
    kcal: eaten.kcal - target.kcal,
    protein: eaten.protein - target.protein,
    fat: eaten.fat - target.fat,
    carbs: eaten.carbs - target.carbs,
  };
}

/** КБЖУ of a portion, from values per 100 g. */
export function macrosForGrams(per100: Macros, grams: number): Macros {
  const portion = (v: number) => round2((v * grams) / 100);
  return {
    kcal: portion(per100.kcal),
    protein: portion(per100.protein),
    fat: portion(per100.fat),
    carbs: portion(per100.carbs),
  };
}
