import { daysBetween } from "@/lib/dates";
import type { FoodIndex } from "@/lib/foods/all-foods";
import { sumMacros, type Macros } from "@/lib/nutrition";
import type { Recipe } from "@/lib/recipes/types";
import type { TrendPoint } from "@/lib/weight/trend";
import { isComplete, type DayTotals } from "./days";
import { dayExtras, FIBER_MIN_GRAMS } from "./extras";
import {
  comparedRanges,
  daysOf,
  monthsOf,
  periodOf,
  rangeOf,
  type ComparedRanges,
  type Period,
  type Range,
} from "./period";

/** More than this above the target is "over", less than this below it is "short". */
const OVER = 1.05;
const SHORT = 0.9;
const MIN_DAYS = 3; // before anything can be called regular
/** Complete days that both periods need before their averages are compared. */
export const MIN_COMPARED = { week: 3, month: 7, year: 30 };
/** Below this share of the calories of a day its fibre, salt and sugar say too little. */
export const GOOD_COVERAGE = 0.9;

export type ResultDay = {
  date: string;
  totals: DayTotals | null;
  /** counted = goes into the averages. */
  status: "counted" | "partial" | "today" | "empty";
  over: boolean;
};

export type Shortage = { key: keyof Macros | "fiber"; short: number; days: number; missing: number };

export type PeriodResults = {
  days: ResultDay[];
  counted: number;
  /** null = no complete day yet. */
  average: Macros | null;
  shortages: Shortage[];
};

const isOver = (kcal: number, target: number) => kcal > target * OVER;

type ByDay = ReadonlyMap<string, DayTotals>;

function resultDays(range: Range, byDay: ByDay, target: Macros, today: string): ResultDay[] {
  return daysOf(range).map((date) => {
    const totals = byDay.get(date) ?? null;
    const status =
      !totals || date > today
        ? "empty"
        : date === today
          ? "today"
          : isComplete(totals, target.kcal)
            ? "counted"
            : "partial";
    return { date, totals, status, over: totals !== null && isOver(totals.kcal, target.kcal) };
  });
}

const countedOf = (days: ResultDay[]) => days.flatMap((d) => (d.status === "counted" ? [d.totals!] : []));

function averageOf(days: Macros[]): Macros | null {
  const n = days.length;
  if (n === 0) return null;
  const sum = sumMacros(days);
  return { kcal: sum.kcal / n, protein: sum.protein / n, fat: sum.fat / n, carbs: sum.carbs / n };
}

export function periodResults(
  period: Period,
  byDay: ByDay,
  target: Macros,
  today: string,
  foods: FoodIndex,
  recipes: ReadonlyMap<string, Recipe>,
): PeriodResults {
  const days = resultDays(rangeOf(period), byDay, target, today);
  const counted = countedOf(days);
  const fiber = counted
    .map((d) => dayExtras(d.entries, foods, recipes).fiber)
    .filter((f) => f.coverage >= GOOD_COVERAGE)
    .map((f) => f.grams);

  const shortage = (key: Shortage["key"], values: number[], wanted: number): Shortage[] => {
    const short = values.filter((v) => v < wanted * SHORT).length;
    const missing = wanted - values.reduce((a, b) => a + b, 0) / values.length;
    return values.length >= MIN_DAYS && short * 2 >= values.length && missing > 0
      ? [{ key, short, days: values.length, missing }]
      : [];
  };
  return {
    days,
    counted: counted.length,
    average: averageOf(counted),
    shortages: [
      ...(["protein", "kcal", "fat", "carbs"] as const).flatMap((key) =>
        shortage(
          key,
          counted.map((d) => d[key]),
          target[key],
        ),
      ),
      ...shortage("fiber", fiber, FIBER_MIN_GRAMS),
    ],
  };
}

export type ResultMonth = {
  /** Its first day. */
  month: string;
  average: Macros | null;
  counted: number;
  over: boolean;
};

/** Average days of the twelve months, out of the days of their year. */
export function monthAverages(days: ResultDay[], year: Period, target: Macros): ResultMonth[] {
  return monthsOf(year).map((month) => {
    const counted = countedOf(days.filter((d) => periodOf("month", d.date).start === month));
    const average = averageOf(counted);
    return { month, average, counted: counted.length, over: average !== null && isOver(average.kcal, target.kcal) };
  });
}

export type Side = {
  /** Days that have passed, complete ones among them, and those of them over the target. */
  days: number;
  counted: number;
  over: number;
  average: Macros | null;
  /** By the trend, in kg. null = the weighings cover less than half of the days. */
  weight: number | null;
};

export type Comparison = { ranges: ComparedRanges; now: Side; before: Side; enough: boolean };

/** Change of the weight trend between the first and the last weighing of the days. */
export function weightChange(trend: TrendPoint[], { from, to }: Range): number | null {
  const points = trend.filter((w) => w.date >= from && w.date <= to);
  return points.length > 1 ? points.at(-1)!.trend - points[0].trend : null;
}

function sideOf(range: Range, byDay: ByDay, target: Macros, today: string, trend: TrendPoint[]): Side {
  const days = resultDays(range, byDay, target, today);
  const counted = countedOf(days);
  const weighed = trend.filter((w) => w.date >= range.from && w.date <= range.to);
  const covered = weighed.length > 1 && daysBetween(weighed[0].date, weighed.at(-1)!.date) * 2 >= days.length;
  return {
    days: days.length,
    counted: counted.length,
    over: days.filter((d) => d.status === "counted" && d.over).length,
    average: averageOf(counted),
    weight: covered ? weightChange(trend, range) : null,
  };
}

/** The period next to the one before it. null = its first day is not over yet. */
export function comparePeriods(
  period: Period,
  byDay: ByDay,
  target: Macros,
  today: string,
  trend: TrendPoint[],
): Comparison | null {
  const ranges = comparedRanges(period, today);
  if (!ranges) return null;
  const now = sideOf(ranges.now, byDay, target, today, trend);
  const before = sideOf(ranges.before, byDay, target, today, trend);
  return { ranges, now, before, enough: Math.min(now.counted, before.counted) >= MIN_COMPARED[period.unit] };
}
