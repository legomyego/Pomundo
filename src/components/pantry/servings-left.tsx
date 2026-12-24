"use client";

import { useTranslations } from "next-intl";
import type { Food } from "@/lib/foods/types";
import type { PantryItem } from "@/lib/pantry/types";

/** "3 порции, 900 г" */
export function ServingsLeft({ item, food }: { item: PantryItem; food: Food }) {
  const t = useTranslations("cooking");
  const tp = useTranslations("pantry");
  if (!food.pieceGrams) return tp("left", { grams: item.gramsLeft });
  return t("left", { n: Math.round((item.gramsLeft / food.pieceGrams) * 10) / 10, grams: Math.round(item.gramsLeft) });
}
