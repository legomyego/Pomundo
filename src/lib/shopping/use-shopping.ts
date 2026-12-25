"use client";

import { useMemo } from "react";
import { toDateKey } from "@/lib/dates";
import { useFoodIndex } from "@/lib/foods/all-foods";
import { NO_LACKS, NO_NEEDS, planLacks, plannedNeeds, type PlanLacks, type PlanNeeds } from "@/lib/planner/needs";
import type { AppData } from "@/lib/store/data";
import { linesToBuy, type ShoppingLine } from "./list";
import { useNotBuying } from "./not-buying";

export type Shopping = {
  lines: ShoppingLine[];
  /** What is missing for the plan and goes on the list. */
  needs: PlanNeeds;
  /** The same by planned meal. */
  lacks: PlanLacks;
  /** Needed for the plan, but the user said there is no need to buy it. */
  skipped: string[];
};

const EMPTY: Shopping = { lines: [], needs: NO_NEEDS, lacks: NO_LACKS, skipped: [] };

/** The shopping list: what the user added, what runs low and what the plan needs. */
export function useShopping(data: AppData | null): Shopping {
  const foods = useFoodIndex(data);
  const notBuying = useNotBuying();
  const today = toDateKey(new Date());
  return useMemo(() => {
    if (!data) return EMPTY;
    const everything = planLacks(data, foods, today);
    const lacks: PlanLacks = new Map(
      [...everything].map(([id, l]) => [
        id,
        { ...l, missing: l.missing.filter(({ foodId }) => !notBuying.includes(foodId)) },
      ]),
    );
    const all = plannedNeeds(everything);
    const needs = plannedNeeds(lacks);
    const skipped = notBuying.filter((id) => all.has(id));
    return { lines: linesToBuy(data, needs, skipped), needs, lacks, skipped };
  }, [data, foods, notBuying, today]);
}
