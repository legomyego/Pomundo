import type { AppData } from "@/lib/store/data";

/** Where food most likely goes: the first meal of the day with nothing in it, or the last one. "" = no meals. */
export function firstFreeMeal({ meals, entries }: Pick<AppData, "meals" | "entries">, date: string): string {
  const used = new Set(entries.filter((e) => e.date === date).map((e) => e.mealId));
  return (meals.find((m) => !used.has(m.id)) ?? meals.at(-1))?.id ?? "";
}
