"use client";

import { useMemo, useState } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { MACRO_FIELDS } from "@/components/diary/macro-inputs";
import { useMacroLine } from "@/components/diary/macro-line";
import { Loading } from "@/components/layout/loading";
import { SectionHeader } from "@/components/layout/section-header";
import { PeriodSwitch } from "@/components/layout/week-switch";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { ComparisonCard } from "@/components/week/comparison-card";
import { ResultsChart, type ChartBar } from "@/components/week/week-chart";
import { addDays, fromDateKey, toDateKey } from "@/lib/dates";
import { totalsByDay } from "@/lib/diary/days";
import { periodOf, rangeOf, UNITS, type Period, type Unit } from "@/lib/diary/period";
import {
  comparePeriods,
  MIN_COMPARED,
  monthAverages,
  periodResults,
  weightChange,
  type ResultDay,
  type ResultMonth,
} from "@/lib/diary/week";
import { useFoodIndex } from "@/lib/foods/all-foods";
import { DEFAULT_TARGETS } from "@/lib/nutrition";
import type { AppData } from "@/lib/store/data";
import { useAppData } from "@/lib/store/store";
import { useToday } from "@/lib/use-today";
import { weightTrend } from "@/lib/weight/trend";

export function WeekView() {
  const t = useTranslations("week");
  const data = useAppData();
  const today = useToday();
  // On a Monday there is nothing to sum up yet, so the week before is shown. The same for months and years.
  const [period, setPeriod] = useState(() => periodOf("week", addDays(toDateKey(new Date()), -1)));

  /** The month or year of what is on the screen, or the latest week or month in it. */
  function show(unit: Unit) {
    const { to } = rangeOf(period);
    const yesterday = addDays(today, -1);
    setPeriod(periodOf(unit, to < yesterday ? to : yesterday));
  }

  if (!data) return <Loading />;
  return (
    <section className="space-y-4">
      <SectionHeader title={t("title")} />
      <div role="group" aria-label={t("period")} className="bg-secondary flex gap-1 rounded-full p-1">
        {UNITS.map((unit) => (
          <Button
            key={unit}
            size="sm"
            className="flex-1 rounded-full"
            variant={unit === period.unit ? "default" : "ghost"}
            aria-pressed={unit === period.unit}
            onClick={() => show(unit)}
          >
            {t(`units.${unit}`)}
          </Button>
        ))}
      </div>
      <PeriodSwitch period={period} onChange={setPeriod} past />
      <Results data={data} period={period} onOpen={setPeriod} />
    </section>
  );
}

type ResultsProps = { data: AppData; period: Period; onOpen: (period: Period) => void };

function Results({ data, period, onOpen }: ResultsProps) {
  const t = useTranslations("week");
  const td = useTranslations("diary");
  const te = useTranslations("extras");
  const format = useFormatter();
  const foods = useFoodIndex(data);
  const today = useToday();
  const { entries, recipes, planRecipes, profile, weights } = data;
  const { unit } = period;
  const target = profile.targets ?? DEFAULT_TARGETS;
  const byDay = useMemo(() => totalsByDay(entries), [entries]);
  const trend = useMemo(() => weightTrend(weights), [weights]);
  const { days, counted, average, shortages } = useMemo(
    () =>
      periodResults(period, byDay, target, today, foods, new Map([...planRecipes, ...recipes].map((r) => [r.id, r]))),
    [period, byDay, target, today, foods, recipes, planRecipes],
  );
  const comparison = useMemo(
    () => comparePeriods(period, byDay, target, today, trend),
    [period, byDay, target, today, trend],
  );

  const n = (v: number) => format.number(v, { maximumFractionDigits: 0 });
  const signed = (v: number) => format.number(Math.round(v), { signDisplay: "exceptZero" });
  const weekday = (date: string) => format.dateTime(fromDateKey(date), { weekday: "long" });
  const over = days.filter((d) => d.over);
  const partial = days.filter((d) => d.status === "partial");
  const weight = weightChange(trend, rangeOf(period));

  // The days of a week are named, those of a month or year would be too many.
  const overText =
    over.length === 0
      ? t("noOver")
      : unit === "week"
        ? t("over", {
            days: over
              .map((d) => t("overDay", { day: weekday(d.date), kcal: n(d.totals!.kcal - target.kcal) }))
              .join(", "),
          })
        : t("overCount", { count: over.length });
  const partialText =
    unit === "week"
      ? t("partial", { days: partial.map((d) => weekday(d.date)).join(", ") })
      : t("partialCount", { count: partial.length });

  return (
    <>
      {days.every((d) => d.status === "empty") ? (
        <p className="text-muted-foreground text-sm">{t("empty", { unit })}</p>
      ) : (
        <>
          <Card>
            <CardHeader>
              <CardTitle>{t(unit === "year" ? "byMonth" : "byDay")}</CardTitle>
            </CardHeader>
            <CardContent>
              {unit === "year" ? (
                <YearChart
                  key={period.start}
                  months={monthAverages(days, period, target)}
                  target={target.kcal}
                  onOpen={(month) => onOpen({ unit: "month", start: month })}
                />
              ) : (
                <DaysChart key={period.start} days={days} target={target.kcal} />
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>{t("average")}</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 text-sm">
              {average ? (
                MACRO_FIELDS.map(({ key, label, unit: measure }) => (
                  <div key={key} className="space-y-1">
                    <div className="flex items-baseline justify-between">
                      <span>{td(label)}</span>
                      <span className="tabular-nums">
                        {n(average[key])} / {n(target[key])} {td(measure)}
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
                {partial.length > 0 && ` ${partialText}`}
              </p>
            </CardContent>
          </Card>

          {comparison && <ComparisonCard unit={unit} comparison={comparison} />}

          <Card>
            <CardHeader>
              <CardTitle>{t("conclusions", { unit })}</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 text-sm">
              <p>{overText}</p>
              {shortages.map((s) => {
                const measure = s.key === "kcal" ? "kcal" : "grams";
                const name = s.key === "fiber" ? te("fiber") : td(MACRO_FIELDS.find((r) => r.key === s.key)!.label);
                return (
                  <p key={s.key}>
                    {t("short", { name, short: s.short, days: s.days, missing: `${n(s.missing)} ${td(measure)}` })}
                  </p>
                );
              })}
              {counted < 3 ? (
                <p className="text-muted-foreground">{t("tooEarly")}</p>
              ) : (
                shortages.length === 0 && <p>{t("noShort")}</p>
              )}
              {weight !== null && (
                <p>
                  {t("weight", {
                    unit,
                    change: format.number(weight, { maximumFractionDigits: 1, signDisplay: "exceptZero" }),
                  })}
                </p>
              )}
            </CardContent>
          </Card>
        </>
      )}
    </>
  );
}

function DaysChart({ days, target }: { days: ResultDay[]; target: number }) {
  const t = useTranslations("week");
  const td = useTranslations("diary");
  const format = useFormatter();
  const line = useMacroLine();
  const week = days.length === 7;

  const bars = days.map(({ date, totals, status, over }): ChartBar => {
    const day = fromDateKey(date);
    const text = totals ? line(totals) : t("nothing");
    return {
      key: date,
      kcal: totals?.kcal ?? 0,
      tone: over ? "over" : status === "counted" ? "full" : "pale",
      mark: week
        ? format.dateTime(day, { weekday: "short" })
        : day.getDate() % 7 === 1
          ? String(day.getDate())
          : undefined,
      title: format.dateTime(day, { weekday: "long", day: "numeric", month: "long" }),
      text: (
        <>
          {text}
          {status === "today" && <span className="text-muted-foreground"> · {td("today").toLowerCase()}</span>}
        </>
      ),
      spoken: text,
    };
  });
  return (
    <ResultsChart
      bars={bars}
      target={target}
      label={t("byDay")}
      legend={t("legend", { kcal: format.number(target, { maximumFractionDigits: 0 }) })}
      hint={t("tap")}
    />
  );
}

type YearProps = { months: ResultMonth[]; target: number; onOpen: (month: string) => void };

function YearChart({ months, target, onOpen }: YearProps) {
  const t = useTranslations("week");
  const format = useFormatter();
  const line = useMacroLine();

  const bars = months.map(({ month, average, counted, over }): ChartBar => {
    const text = average ? line(average) : t("noFullDays");
    const few = counted < MIN_COMPARED.month;
    return {
      key: month,
      kcal: average?.kcal ?? 0,
      tone: few ? "pale" : over ? "over" : "full",
      mark: format.dateTime(fromDateKey(month), { month: "narrow" }),
      title: format.dateTime(fromDateKey(month), { month: "long" }),
      text: average ? (
        <>
          <p>{text}</p>
          <p className="text-muted-foreground text-xs">{t("monthDays", { count: counted })}</p>
          <Button variant="outline" size="sm" className="mt-2" onClick={() => onOpen(month)}>
            {t("openMonth")}
          </Button>
        </>
      ) : (
        text
      ),
      spoken: text,
    };
  });
  return (
    <ResultsChart
      bars={bars}
      target={target}
      label={t("byMonth")}
      legend={t("legendYear", {
        kcal: format.number(target, { maximumFractionDigits: 0 }),
        min: MIN_COMPARED.month,
      })}
      hint={t("tapMonth")}
    />
  );
}
