import { addDays, addMonths, fromDateKey, mondayOf } from "@/lib/dates";

export const UNITS = ["week", "month", "year"] as const;
export type Unit = (typeof UNITS)[number];

/** A calendar week, month or year by its first day. */
export type Period = { unit: Unit; start: string };
/** Days from the first to the last, both included. */
export type Range = { from: string; to: string };

const MONTHS = { month: 1, year: 12 };

export function periodOf(unit: Unit, day: string): Period {
  if (unit === "week") return { unit, start: mondayOf(day) };
  const month = addMonths(day, 0);
  return { unit, start: unit === "month" ? month : addMonths(month, -fromDateKey(day).getMonth()) };
}

export function shiftPeriod({ unit, start }: Period, by: number): Period {
  return { unit, start: unit === "week" ? addDays(start, 7 * by) : addMonths(start, MONTHS[unit] * by) };
}

export const rangeOf = (period: Period): Range => ({
  from: period.start,
  to: addDays(shiftPeriod(period, 1).start, -1),
});

export function daysOf({ from, to }: Range): string[] {
  const days: string[] = [];
  for (let day = from; day <= to; day = addDays(day, 1)) days.push(day);
  return days;
}

/** First days of the months of a year. */
export const monthsOf = (year: Period): string[] => Array.from({ length: 12 }, (_, i) => addMonths(year.start, i));

/** The same weekday, day of the month or date one period earlier. A shorter month ends on its last day. */
function sameDayBefore(unit: Unit, day: string): string {
  if (unit === "week") return addDays(day, -7);
  const month = addMonths(day, -MONTHS[unit]);
  const last = addDays(addMonths(month, 1), -1);
  const same = addDays(month, fromDateKey(day).getDate() - 1);
  return same < last ? same : last;
}

export type ComparedRanges = { now: Range; before: Range; /** The period is still going on. */ cut: boolean };

/**
 * What of a period to put next to the one before it. Of a period that is not over only the days until yesterday,
 * and as many of the one before. null = not a single day has passed yet.
 */
export function comparedRanges(period: Period, today: string): ComparedRanges | null {
  const now = rangeOf(period);
  const before = rangeOf(shiftPeriod(period, -1));
  if (now.to < today) return { now, before, cut: false };
  const yesterday = addDays(today, -1);
  if (yesterday < now.from) return null;
  return {
    now: { from: now.from, to: yesterday },
    before: { from: before.from, to: sameDayBefore(period.unit, yesterday) },
    cut: true,
  };
}
