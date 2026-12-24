import { stableId } from "@/lib/ids";

/** One row per food in a household, even when two devices add the same food without a connection. */
export function pantryItemId(householdId: string | null, foodId: string): string {
  return stableId(`pantry|${householdId ?? ""}|${foodId}`);
}
