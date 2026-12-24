"use client";

import { useMemo, useState } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { SectionHeader } from "@/components/layout/section-header";
import { WeekSwitch } from "@/components/layout/week-switch";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { WeekChart } from "@/components/week/week-chart";
import { addDays, fromDateKey, mondayOf, toDateKey } from "@/lib/dates";
import { totalsByDay } from "@/lib/diary/days";
import { weekResults } from "@/lib/diary/week";
import { useFoodIndex } from "@/lib/foods/all-foods";
import { DEFAULT_TARGETS } from "@/lib/nutrition";
import type { AppData } from "@/lib/store/data";
import { useAppData } from "@/lib/store/store";
import { weightTrend } from "@/lib/weight/trend";

const ROWS = [
  { key: "kcal", label: "calories", unit: "kcal" },
  { key: "protein", label: "protein", unit: "grams" },
  { key: "fat", label: "fat", unit: "grams" },
  { key: "carbs", label: "carbs", unit: "grams" },
] as const;

export function WeekView() {
  const t = useTranslations("week");
  const td = useTranslations("diary");
  const data = useAppData();
  // On a Monday there is nothing to sum up yet, so the week before is shown.
  const [monday, setMonday] = useState(() => mondayOf(addDays(toDateKey(new Date()), -1)));

  if (!data) return <p className="text-muted-foreground py-8 text-center text-sm">{td("loading")}</p>;
  return (
    <section className="space-y-4">
      <SectionHeader title={t("title")} />
      <WeekSwitch monday={monday} onChange={setMonday} />
      <Results data={data} monday={monday} />
    </section>
  );
}

function Results({ data, monday }: { data: AppData; monday: string }) {
  const t = useTranslations("week");
  const td = useTranslations("diary");
  const te = useTranslations("extras");
  const format = useFormatter();
  const foods = useFoodIndex(data);
  const today = toDateKey(new Date());
  const { entries, recipes, planRecipes, profile } = data;
  const target = profile.targets ?? DEFAULT_TARGETS;
  const { days, counted, average, shortages } = useMemo(
    () =>
      weekResults(
        monday,
        totalsByDay(entries),
        target,
        today,
        foods,
        new Map([...planRecipes, ...recipes].map((r) => [r.id, r])),
      ),
    [monday, entries, target, today, foods, recipes, planRecipes],
  );

  const n = (v: number) => format.number(v, { maximumFractionDigits: 0 });
  const signed = (v: number) => format.number(Math.round(v), { signDisplay: "exceptZero" });
  const weekday = (date: string) => format.dateTime(fromDateKey(date), { weekday: "long" });
  const over = days.filter((d) => d.over);
  const partial = days.filter((d) => d.status === "partial");
  const weights = weightTrend(data.weights).filter((w) => w.date >= monday && w.date <= addDays(monday, 6));

  if (days.every((d) => d.status === "empty")) return <p className="text-muted-foreground text-sm">{t("empty")}</p>;

  return (
    <>
      <Card>
        <CardHeader>
          <CardTitle>{t("byDay")}</CardTitle>
        </CardHeader>
        <CardContent>
          <WeekChart key={monday} days={days} target={target.kcal} />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{t("average")}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3 text-sm">
          {average ? (
            ROWS.map(({ key, label, unit }) => (
              <div key={key} className="space-y-1">
                <div className="flex items-baseline justify-between">
                  <span>{td(label)}</span>
                  <span className="tabular-nums">
                    {n(average[key])} / {n(target[key])} {td(unit)}
                    <span className="text-muted-foreground ml-2">({signed(average[key] - target[key])})</span>
                  </span>
                </div>
                <Progress value={target[key] > 0 ? (average[key] / target[key]) * 100 : 0} aria-label={td(label)} />
              </div>
            ))
          ) : (
            <p>{t("noCompleteDays")}</p>
          )}
          <p className="text-muted-foreground text-xs">
            {t("counted", { count: counted })}
            {partial.length > 0 && ` ${t("partial", { days: partial.map((d) => weekday(d.date)).join(", ") })}`}
          </p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{t("conclusions")}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2 text-sm">
          <p>
            {over.length > 0
              ? t("over", {
                  days: over
                    .map((d) => t("overDay", { day: weekday(d.date), kcal: n(d.totals!.kcal - target.kcal) }))
                    .join(", "),
                })
              : t("noOver")}
          </p>
          {shortages.map((s) => {
            const unit = s.key === "kcal" ? "kcal" : "grams";
            const name = s.key === "fiber" ? te("fiber") : td(ROWS.find((r) => r.key === s.key)!.label);
            return (
              <p key={s.key}>
                {t("short", { name, short: s.short, days: s.days, missing: `${n(s.missing)} ${td(unit)}` })}
              </p>
            );
          })}
          {counted < 3 ? (
            <p className="text-muted-foreground">{t("tooEarly")}</p>
          ) : (
            shortages.length === 0 && <p>{t("noShort")}</p>
          )}
          {weights.length > 1 && (
            <p>
              {t("weight", {
                change: format.number(weights.at(-1)!.trend - weights[0].trend, {
                  maximumFractionDigits: 1,
                  signDisplay: "exceptZero",
                }),
              })}
            </p>
          )}
        </CardContent>
      </Card>
    </>
  );
}
