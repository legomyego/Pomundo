"use client";

import { useMemo } from "react";
import type { FoodIndex } from "@/lib/foods/all-foods";
import { useNotBuying } from "@/lib/shopping/not-buying";
import type { AppData } from "@/lib/store/data";
import { DEFAULT_SHAPE, type MealShape } from "@/lib/suggest/shape";
import type { DayContext } from "@/lib/suggest/sources";
import { useToday } from "@/lib/use-today";

const NO_CHOICES = {};

/** What the search for meals looks at. `choices` = foods switched on and off, see lib/suggest/skip.ts. */
export function useDayContext(
  data: AppData,
  foods: FoodIndex,
  date: string,
  choices: Record<string, boolean> = NO_CHOICES,
  shape: MealShape = DEFAULT_SHAPE,
): DayContext {
  const today = useToday();
  const atHome = useNotBuying();
  return useMemo(
    () => ({ data, foods, date, today, choices, shape, atHome }),
    [data, foods, date, today, choices, shape, atHome],
  );
}
