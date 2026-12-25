import { addDays } from "@/lib/dates";
import type { FoodIndex } from "@/lib/foods/all-foods";
import { sumMacros, type Macros } from "@/lib/nutrition";
import type { Recipe } from "@/lib/recipes/types";
import { isComplete, type DayTotals } from "./days";
import { dayExtras, FIBER_MIN_GRAMS } from "./extras";

/** More than this above the target is "over", less than this below it is "short". */
const OVER = 1.05;
const SHORT = 0.9;
const MIN_DAYS = 3; // before anything can be called regular
/** Below this share of the calories of a day its fibre, salt and sugar say too little. */
export const GOOD_COVERAGE = 0.9;

export type WeekDay = {
  date: string;
  totals: DayTotals | null;
  /** counted = goes into the averages. */
  status: "counted" | "partial" | "today" | "empty";
  over: boolean;
};

export type Shortage = { key: keyof Macros | "fiber"; short: number; days: number; missing: number };

export type WeekResults = {
  days: WeekDay[];
  counted: number;
  /** null = no complete day yet. */
  average: Macros | null;
  shortages: Shortage[];
};

const isOver = (kcal: number, target: number) => kcal > target * OVER;

export function weekResults(
  monday: string,
  byDay: ReadonlyMap<string, DayTotals>,
  target: Macros,
  today: string,
  foods: FoodIndex,
  recipes: ReadonlyMap<string, Recipe>,
): WeekResults {
  const days = Array.from({ length: 7 }, (_, i): WeekDay => {
    const date = addDays(monday, i);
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
  const counted = days.flatMap((d) => (d.status === "counted" ? [d.totals!] : []));
  if (counted.length === 0) return { days, counted: 0, average: null, shortages: [] };

  const sum = sumMacros(counted);
  const n = counted.length;
  const average = { kcal: sum.kcal / n, protein: sum.protein / n, fat: sum.fat / n, carbs: sum.carbs / n };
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
    counted: n,
    average,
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
