"use client";

import { useFormatter, useTranslations } from "next-intl";
import type { Macros } from "@/lib/nutrition";

/** "520 ккал · Б 40 Ж 12 У 60", which breaks only at the dot. */
export function useMacroLine(): (m: Macros, digits?: number) => string {
  const t = useTranslations("diary");
  const format = useFormatter();
  return (m, digits = 0) => {
    const n = (v: number) => format.number(v, { maximumFractionDigits: digits });
    return t("mealTotal", { kcal: n(m.kcal), protein: n(m.protein), fat: n(m.fat), carbs: n(m.carbs) });
  };
}
