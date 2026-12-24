"use client";

import { useTranslations } from "next-intl";
import { useMacroLine } from "@/components/diary/macro-line";
import { PlannedLine } from "@/components/planner/planned-line";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { MealSlot } from "@/lib/diary/types";
import { useFoodIndex } from "@/lib/foods/all-foods";
import { sumMacros } from "@/lib/nutrition";
import { plannerActions } from "@/lib/planner/actions";
import type { AppData } from "@/lib/store/data";

type Props = { data: AppData; date: string; mealName: (meal: MealSlot) => string };

/** The user's own plan for the day, in the diary. */
export function DayPlanCard({ data, date, mealName }: Props) {
  const t = useTranslations("planner");
  const line = useMacroLine();
  const foods = useFoodIndex(data);
  const items = data.planned.filter((p) => p.date === date);
  if (items.length === 0) return null;
  const left = items.filter((p) => !p.eaten);
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("dayTitle")}</CardTitle>
        {left.length > 1 && (
          <Button variant="outline" size="sm" onClick={() => plannerActions.eat(left, foods)}>
            {t("eatAll")}
          </Button>
        )}
      </CardHeader>
      <CardContent className="space-y-3 text-sm">
        <p className="text-muted-foreground tabular-nums">{line(sumMacros(items))}</p>
        {data.meals
          .filter((m) => items.some((p) => p.mealId === m.id))
          .map((meal) => (
            <section key={meal.id}>
              <h3 className="font-medium">{mealName(meal)}</h3>
              <ul className="divide-y">
                {items
                  .filter((p) => p.mealId === meal.id)
                  .map((item) => (
                    <PlannedLine key={item.id} item={item} foods={foods} />
                  ))}
              </ul>
            </section>
          ))}
      </CardContent>
    </Card>
  );
}
