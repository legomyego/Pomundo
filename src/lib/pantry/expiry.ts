import { daysBetween } from "@/lib/dates";
import { round2 } from "@/lib/numbers";
import type { Batch, PantryItem } from "./types";

// Best-before dates. The stock of a food is one number, and batches lie in it like layers: the earliest date
// on top, food without a date at the bottom. What is eaten comes off the top. take_due_expiry() in
// supabase/migrations follows the same rule.

type Stock = Pick<PantryItem, "gramsLeft" | "batches">;
type Part = { date: string | null; grams: number };

/** Dates this close are shown as urgent and go first in the suggestions. */
export const SOON_DAYS = 2;

function parts({ gramsLeft, batches = [] }: Stock): Part[] {
  let level = gramsLeft;
  const found: Part[] = [];
  for (const { date, floor } of batches) {
    if (level > floor) {
      found.push({ date, grams: round2(level - floor) });
      level = floor;
    }
  }
  return level > 0 ? [...found, { date: null, grams: level }] : found;
}

function toBatches(items: Part[]): Batch[] {
  const sorted = [...items].sort((a, b) => (a.date ?? "9999").localeCompare(b.date ?? "9999"));
  if (sorted.every((p) => p.date === null)) return [];
  let level = sorted.reduce((sum, p) => sum + p.grams, 0);
  return sorted.map(({ date, grams }) => {
    level = Math.max(round2(level - grams), 0);
    return { date, floor: level };
  });
}

/** Batches after `grams` more were bought. */
export const withBatch = (stock: Stock, grams: number, date: string | null) =>
  toBatches([...parts(stock), { date, grams }]);

/** The earliest batch gets another date, null = no date. */
export function withDate(stock: Stock, date: string | null): Batch[] {
  const [first, ...rest] = parts(stock);
  return first ? toBatches([{ ...first, date }, ...rest]) : [];
}

/** The date of what has to be eaten first. */
export const bestBefore = (stock: Stock): string | null => parts(stock)[0]?.date ?? null;

/** Later dates, for the details of the item. */
export const laterDates = (stock: Stock): string[] =>
  parts(stock)
    .slice(1)
    .flatMap((p) => p.date ?? []);

/** Days until the date: 0 = today, negative = it has passed, null = no date. */
export function daysToExpiry(stock: Stock, today: string): number | null {
  const date = bestBefore(stock);
  return date === null ? null : daysBetween(today, date);
}

/** The date is today or has passed: eat it or throw it away. */
export function isDue(stock: Stock, today: string): boolean {
  const days = daysToExpiry(stock, today);
  return days !== null && days <= 0;
}
