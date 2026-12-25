"use client";

import { useTranslations } from "next-intl";
import type { FoodIndex } from "@/lib/foods/all-foods";
import { isDish } from "@/lib/foods/kinds";
import type { Missing } from "@/lib/planner/needs";
import type { SuggestionPart } from "@/lib/suggest/suggest";

/** "2 шт., 110 г" or "150 г". */
export function usePartAmount(): (part: SuggestionPart) => string {
  const t = useTranslations("suggest");
  return ({ food, grams }) => {
    return food?.pieceGrams && !isDish(food) && grams % food.pieceGrams === 0
      ? t("pieces", { n: grams / food.pieceGrams, grams })
      : t("grams", { grams: Math.round(grams) });
  };
}

/** "Рис 80 г, Говядина 300 г". */
export function useMissingLine(foods: FoodIndex): (missing: Missing[]) => string {
  const t = useTranslations("restDay");
  return (missing) =>
    missing
      .map(({ foodId, grams }) => t("foodGrams", { name: foods.get(foodId)?.name ?? "?", grams: Math.ceil(grams) }))
      .join(", ");
}
