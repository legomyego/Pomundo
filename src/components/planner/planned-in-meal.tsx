"use client";

import { useTranslations } from "next-intl";
import { PlannedLine } from "@/components/planner/planned-line";
import { Button } from "@/components/ui/button";
import type { FoodIndex } from "@/lib/foods/all-foods";
import { plannerActions } from "@/lib/planner/actions";
import type { PlanLacks } from "@/lib/planner/needs";
import type { AppData } from "@/lib/store/data";

type Props = { data: AppData; date: string; mealId: string; foods: FoodIndex; lacks: PlanLacks };

/** What the user planned for a meal and has not eaten yet, in the diary. */
export function PlannedInMeal({ data, date, mealId, foods, lacks }: Props) {
  const t = useTranslations("planner");
  const left = data.planned.filter((p) => p.date === date && p.mealId === mealId && !p.eaten);
  if (left.length === 0) return null;
  return (
    <section className="border-input mt-2 rounded-xl border border-dashed px-3 py-1">
      <div className="flex min-h-9 items-center justify-between gap-2">
        <h3 className="text-muted-foreground text-xs font-medium">{t("dayTitle")}</h3>
        {left.length > 1 && (
          <Button variant="link" size="sm" className="px-0" onClick={() => plannerActions.eat(left, foods)}>
            {t("eatAll")}
          </Button>
        )}
      </div>
      <ul className="divide-y">
        {left.map((item) => (
          <PlannedLine key={item.id} item={item} foods={foods} lacks={lacks} />
        ))}
      </ul>
    </section>
  );
}
