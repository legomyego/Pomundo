export type Macros = {
  kcal: number;
  protein: number;
  fat: number;
  carbs: number;
};

export const MEALS = ["breakfast", "lunch", "dinner", "snack"] as const;
export type Meal = (typeof MEALS)[number];

// Used until the profile is loaded from Supabase (profiles.*_target).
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
