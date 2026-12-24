"use client";

import { useCallback } from "react";
import { useTranslations } from "next-intl";
import type { MealSlot } from "@/lib/diary/types";
import { MEALS } from "@/lib/nutrition";
import { DATABASE_MEAL_NAMES } from "@/lib/store/import";

/** Names of meals as the user sees them. The four usual ones follow the language until they are renamed. */
export function useMealName(): (meal: Pick<MealSlot, "name" | "key">) => string {
  const t = useTranslations("diary");
  return useCallback(
    ({ name, key }) => {
      const usual = name === null ? key : MEALS.find((k) => DATABASE_MEAL_NAMES[k] === name);
      return usual ? t(`meals.${usual}`) : (name ?? t("newMealName"));
    },
    [t],
  );
}
