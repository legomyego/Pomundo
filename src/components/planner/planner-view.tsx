"use client";

import { useState } from "react";
import Link from "next/link";
import { useFormatter, useTranslations } from "next-intl";
import { Plus, Repeat2, ShoppingCart } from "lucide-react";
import { useMacroLine } from "@/components/diary/macro-line";
import { useMealName } from "@/components/diary/meal-name";
import { Loading } from "@/components/layout/loading";
import { NeedsDatabase } from "@/components/layout/needs-database";
import { SectionHeader } from "@/components/layout/section-header";
import { WeekSwitch } from "@/components/layout/week-switch";
import { PlanFoodAmount, PlanRecipeAmount } from "@/components/planner/plan-amount";
import { PlannedLine } from "@/components/planner/planned-line";
import { FoodDialog } from "@/components/search/search-dialog";
import { SyncStatus } from "@/components/sync/sync-status";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { addDays, fromDateKey, mondayOf } from "@/lib/dates";
import type { MealSlot } from "@/lib/diary/types";
import { useFoodIndex } from "@/lib/foods/all-foods";
import { DEFAULT_TARGETS, sumMacros } from "@/lib/nutrition";
import { plannerActions } from "@/lib/planner/actions";
import { canExtend } from "@/lib/store/data";
import { useAppData } from "@/lib/store/store";
import { useShopping } from "@/lib/shopping/use-shopping";
import { useToday } from "@/lib/use-today";
import { cn } from "@/lib/utils";

export function PlannerView() {
  const t = useTranslations("planner");
  const td = useTranslations("diary");
  const ts = useTranslations("search");
  const format = useFormatter();
  const line = useMacroLine();
  const mealName = useMealName();
  const data = useAppData();
  const foods = useFoodIndex(data);
  const { needs, lacks } = useShopping(data);
  const today = useToday();
  const [monday, setMonday] = useState(() => mondayOf(today));
  const [picking, setPicking] = useState<{ date: string; meal: MealSlot } | null>(null);

  if (!data) return <Loading />;
  if (!canExtend(data)) {
    return (
      <section className="space-y-4">
        <SectionHeader title={t("title")} />
        <NeedsDatabase known={data.extended !== null} />
      </section>
    );
  }

  const target = data.profile.targets ?? DEFAULT_TARGETS;
  const inWeek = (from: string) => data.planned.filter((p) => p.date >= from && p.date < addDays(from, 7));
  const canRepeat = inWeek(monday).length === 0 && inWeek(addDays(monday, -7)).length > 0;
  const add = (dish: Parameters<React.ComponentProps<typeof PlanFoodAmount>["onSave"]>[0]) => {
    if (picking) plannerActions.add({ ...dish, date: picking.date, mealId: picking.meal.id });
    setPicking(null);
  };

  return (
    <section className="space-y-4">
      <SectionHeader title={t("title")} />
      <WeekSwitch monday={monday} onChange={setMonday} />

      {needs.size > 0 ? (
        <Button asChild variant="outline" className="w-full">
          <Link href="/shopping">
            <ShoppingCart />
            {t("toBuy", { count: needs.size })}
          </Link>
        </Button>
      ) : (
        <p className="text-muted-foreground text-sm">{t("hint")}</p>
      )}
      {canRepeat && (
        <Button variant="outline" className="w-full" onClick={() => plannerActions.repeatWeek(monday)}>
          <Repeat2 />
          {t("repeat")}
        </Button>
      )}

      {Array.from({ length: 7 }, (_, i) => addDays(monday, i)).map((date) => {
        const items = data.planned.filter((p) => p.date === date);
        // Days of this week that went by without a plan only push today down.
        if (date < today && items.length === 0 && monday === mondayOf(today)) return null;
        const total = sumMacros(items);
        return (
          <Card key={date} className={cn("gap-3", date < today && "opacity-70")}>
            <CardHeader>
              <CardTitle className="first-letter:uppercase">
                {format.dateTime(fromDateKey(date), { weekday: "long", day: "numeric", month: "long" })}
              </CardTitle>
              {date === today && <span className="text-primary text-xs font-medium">{td("today")}</span>}
            </CardHeader>
            <CardContent className="space-y-2">
              {items.length > 0 && (
                <p className="text-muted-foreground text-xs tabular-nums">
                  {t("total", { total: line(total), target: format.number(target.kcal) })}
                </p>
              )}
              {data.meals.map((meal) => (
                <section key={meal.id}>
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-medium">{mealName(meal)}</h3>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="size-8"
                      aria-label={t("addTo", { meal: mealName(meal) })}
                      onClick={() => setPicking({ date, meal })}
                    >
                      <Plus />
                    </Button>
                  </div>
                  <ul className="divide-y">
                    {items
                      .filter((p) => p.mealId === meal.id)
                      .map((item) => (
                        <PlannedLine key={item.id} item={item} foods={foods} lacks={lacks} canDelete />
                      ))}
                  </ul>
                </section>
              ))}
            </CardContent>
          </Card>
        );
      })}
      <SyncStatus className="text-center" />

      <FoodDialog
        start={picking ? "search" : null}
        onClose={() => setPicking(null)}
        title={picking ? ts("title", { meal: mealName(picking.meal) }) : ""}
        amount={(context) => <PlanFoodAmount {...context} onSave={add} />}
        recipeAmount={(context) => <PlanRecipeAmount {...context} onSave={add} />}
      />
    </section>
  );
}
