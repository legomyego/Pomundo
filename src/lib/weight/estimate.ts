import { addDays, daysBetween } from "@/lib/dates";
import { isComplete, type DayTotals } from "@/lib/diary/days";
import type { Macros } from "@/lib/nutrition";
import { ageOn, GOAL_FACTOR, MIN_AGE, MIN_KCAL } from "@/lib/profile/norm";
import type { Profile } from "@/lib/profile/types";
import { byDate } from "./trend";
import type { WeightEntry } from "./types";

// How many calories the user really spends: what was eaten minus what stayed as body weight.
// A straight line through the weighings of the last four weeks gives the change per day.

const WINDOW_DAYS = 28;
export const MIN_DAYS = 14;
export const MIN_WEIGHINGS = 8;
const MIN_LOGGED = 0.7; // of the days
/** Usual estimate for a kilogram of body weight. In the first weeks of a diet water makes it less exact. */
const KCAL_PER_KG = 7700;
/** With a wider error the advice would be a guess. */
const MAX_ERROR_KCAL = 200;
const PLAUSIBLE = { min: 1000, max: 6000 };

export type Estimate =
  /** Too few weighings, or they cover too few days. */
  | { kind: "weigh"; weighings: number; days: number }
  /** Too many days without a complete diary. */
  | { kind: "diary"; logged: number; days: number }
  /** The weight jumps too much for a conclusion, or the numbers contradict each other. */
  | { kind: "noisy" }
  | {
      kind: "ready";
      /** Calories that would keep the weight. */
      kcal: number;
      error: number;
      eaten: number;
      kgPerWeek: number;
      logged: number;
      days: number;
    };

const mean = (values: number[]) => values.reduce((a, b) => a + b, 0) / values.length;
const roundTo = (value: number, step: number) => Math.round(value / step) * step;

export function estimateSpending(
  weights: WeightEntry[],
  days: ReadonlyMap<string, DayTotals>,
  targetKcal: number,
  today: string,
): Estimate {
  const from = addDays(today, -WINDOW_DAYS);
  const used = byDate(weights).filter((w) => w.date >= from && w.date <= today);
  const span = used.length > 1 ? daysBetween(used[0].date, used.at(-1)!.date) : 0;
  if (used.length < MIN_WEIGHINGS || span < MIN_DAYS) return { kind: "weigh", weighings: used.length, days: span };

  // What is eaten on the day of the last weighing is not in that weight yet.
  const eaten: number[] = [];
  for (let i = 0; i < span; i++) {
    const day = days.get(addDays(used[0].date, i));
    if (day && isComplete(day, targetKcal)) eaten.push(day.kcal);
  }
  if (eaten.length < span * MIN_LOGGED) return { kind: "diary", logged: eaten.length, days: span };

  const x = used.map((w) => daysBetween(used[0].date, w.date));
  const mx = mean(x);
  const my = mean(used.map((w) => w.kg));
  const sxx = x.reduce((sum, v) => sum + (v - mx) ** 2, 0);
  const slope = used.reduce((sum, w, i) => sum + (x[i] - mx) * (w.kg - my), 0) / sxx;
  const rest = used.reduce((sum, w, i) => sum + (w.kg - my - slope * (x[i] - mx)) ** 2, 0);
  const error = Math.sqrt(rest / (used.length - 2) / sxx) * KCAL_PER_KG;
  const kcal = mean(eaten) - slope * KCAL_PER_KG;
  if (error > MAX_ERROR_KCAL || kcal < PLAUSIBLE.min || kcal > PLAUSIBLE.max) return { kind: "noisy" };

  return {
    kind: "ready",
    kcal: roundTo(kcal, 10),
    error: Math.max(roundTo(error, 10), 10),
    eaten: mean(eaten),
    kgPerWeek: slope * 7,
    logged: eaten.length,
    days: span,
  };
}

const MIN_CARBS = 50;

/**
 * Daily target for the goal in the profile. Protein stays, carbs take the difference, then fat.
 * null = no goal is chosen, or the person is too young for advice about calories.
 */
export function suggestTarget(
  spent: number,
  { goal, sex, birthDate }: Pick<Profile, "goal" | "sex" | "birthDate">,
  target: Macros,
  today: string,
): Macros | null {
  if (!goal || (birthDate && ageOn(birthDate, today) < MIN_AGE)) return null;
  const kcal = Math.max(roundTo(spent * GOAL_FACTOR[goal], 10), MIN_KCAL[sex ?? "male"]);
  const { protein } = target;
  const carbs = Math.max(roundTo((kcal - protein * 4 - target.fat * 9) / 4, 5), MIN_CARBS);
  const fat = Math.min(target.fat, Math.max(roundTo((kcal - protein * 4 - carbs * 4) / 9, 5), 0));
  return { kcal, protein, fat, carbs };
}

/** A smaller difference is within the error of any food diary. */
export const isSameTarget = (a: number, b: number) => Math.abs(a - b) < 50;
