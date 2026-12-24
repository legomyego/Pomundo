import { sumMacros, type Macros } from "@/lib/nutrition";
import type { DiaryEntry } from "./types";

export type DayTotals = Macros & { date: string; entries: DiaryEntry[] };

export function totalsByDay(entries: DiaryEntry[]): Map<string, DayTotals> {
  const days = new Map<string, DiaryEntry[]>();
  for (const e of entries) {
    const day = days.get(e.date);
    if (day) day.push(e);
    else days.set(e.date, [e]);
  }
  return new Map([...days].map(([date, list]) => [date, { date, entries: list, ...sumMacros(list) }]));
}

/** Less than half of the target usually means that something was not written down. */
export const isComplete = (day: Macros, targetKcal: number) => day.kcal >= targetKcal * 0.5;
