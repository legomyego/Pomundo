"use client";

import { useFormatter, useTranslations } from "next-intl";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { fromDateKey } from "@/lib/dates";
import type { PlannedMeal } from "@/lib/sheet-import/plan";
import { cn } from "@/lib/utils";

export type MealRow = {
  planned: PlannedMeal;
  slotName: string;
  selected: boolean;
  imported: boolean;
  /** Calories already recorded that day by other means. null = the day is empty. */
  dayKcal: number | null;
};

type Props = { rows: MealRow[]; onToggle: (key: string, selected: boolean) => void };

/** Everything that will be added, exactly as it will be saved. */
export function MealList({ rows, onToggle }: Props) {
  const t = useTranslations("import");
  const td = useTranslations("diary");
  const format = useFormatter();
  const n = (v: number) => format.number(v, { maximumFractionDigits: 0 });

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("meals")}</CardTitle>
        <span className="text-muted-foreground text-sm">
          {t("mealsCount", { selected: rows.filter((r) => r.selected).length, total: rows.length })}
        </span>
      </CardHeader>
      <CardContent>
        <ul className="divide-y text-sm">
          {rows.map(({ planned: { meal, parts, reason }, slotName, selected, imported, dayKcal }) => (
            <li key={meal.key}>
              <label className={cn("flex items-start gap-3 py-3", imported && "opacity-60")}>
                <input
                  type="checkbox"
                  className="accent-primary mt-0.5 size-4 shrink-0"
                  checked={selected}
                  disabled={imported}
                  onChange={(e) => onToggle(meal.key, e.target.checked)}
                />
                <span className="min-w-0 flex-1 space-y-1">
                  <span className="block font-medium">
                    {format.dateTime(fromDateKey(meal.date), { day: "numeric", month: "long" })} · {slotName}
                  </span>
                  <span className="block tabular-nums">
                    {td("mealTotal", {
                      kcal: n(meal.total.kcal),
                      protein: n(meal.total.protein),
                      fat: n(meal.total.fat),
                      carbs: n(meal.total.carbs),
                    })}
                  </span>
                  <span className="text-muted-foreground block break-words">
                    {parts
                      ? parts.map((p) => `${p.food.name} ${n(p.grams)} ${td("grams")}`).join(", ")
                      : meal.composition}
                  </span>
                  {imported ? (
                    <span className="block">{t("alreadyImported")}</span>
                  ) : (
                    <>
                      <span className="text-muted-foreground block text-xs break-words">
                        {parts ? t("asFoods") : t("asTotal")}
                        {reason?.kind === "no_amount" && `: ${t("reason.no_amount")}`}
                        {reason?.kind === "unknown" && `: ${t("reason.unknown", { names: reason.names.join(", ") })}`}
                        {reason?.kind === "mismatch" && `: ${t("reason.mismatch", { kcal: n(reason.kcal) })}`}
                      </span>
                      {dayKcal !== null && (
                        <span className="text-destructive block text-xs">
                          {t("dayHasEntries", { kcal: n(dayKcal) })}
                        </span>
                      )}
                    </>
                  )}
                </span>
              </label>
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}
