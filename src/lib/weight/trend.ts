import { daysBetween } from "@/lib/dates";
import type { WeightEntry } from "./types";

const SMOOTH_DAYS = 7;

export type TrendPoint = WeightEntry & { trend: number };

export const byDate = (weights: WeightEntry[]) => [...weights].sort((a, b) => a.date.localeCompare(b.date));

/** Weight jumps by a kilogram from water and salt alone, so the line follows the average of about a week. */
export function weightTrend(weights: WeightEntry[]): TrendPoint[] {
  const points: TrendPoint[] = [];
  for (const w of byDate(weights)) {
    const last = points.at(-1);
    const share = last ? 1 - Math.exp(-daysBetween(last.date, w.date) / SMOOTH_DAYS) : 1;
    points.push({ ...w, trend: last ? last.trend + share * (w.kg - last.trend) : w.kg });
  }
  return points;
}
