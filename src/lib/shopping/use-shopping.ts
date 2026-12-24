"use client";

import { useMemo } from "react";
import { toDateKey } from "@/lib/dates";
import { useFoodIndex } from "@/lib/foods/all-foods";
import { NO_NEEDS, plannedNeeds, type PlanNeeds } from "@/lib/planner/needs";
import type { AppData } from "@/lib/store/data";
import { linesToBuy, type ShoppingLine } from "./list";
import { useNotBuying } from "./not-buying";

export type Shopping = {
  lines: ShoppingLine[];
  /** What is missing for the plan and goes on the list. */
  needs: PlanNeeds;
  /** Needed for the plan, but the user said there is no need to buy it. */
  skipped: string[];
};

const EMPTY: Shopping = { lines: [], needs: NO_NEEDS, skipped: [] };

/** The shopping list: what the user added, what runs low and what the plan needs. */
export function useShopping(data: AppData | null): Shopping {
  const foods = useFoodIndex(data);
  const notBuying = useNotBuying();
  const today = toDateKey(new Date());
  return useMemo(() => {
    if (!data) return EMPTY;
    const all = plannedNeeds(data, foods, today);
    const needs = new Map([...all].filter(([id]) => !notBuying.includes(id)));
    return { lines: linesToBuy(data, needs), needs, skipped: notBuying.filter((id) => all.has(id)) };
  }, [data, foods, notBuying, today]);
}
