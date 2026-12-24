/** Somebody who shares the stock and the shopping list. */
export type Person = { id: string; name: string | null; role: "owner" | "member" };

/** A part of the stock set aside for a dish. */
export type Reservation = {
  id: string;
  itemId: string;
  /** Who is going to cook. null = the user of this browser, not saved yet. */
  userId: string | null;
  grams: number;
  recipeId: string | null;
  /** Name of the dish: the recipe itself is private to its owner. */
  label: string | null;
  plannedFor: string | null; // YYYY-MM-DD
  createdAt: string; // ISO
};

/** A new account gets its email as the name, and the whole address is not needed here. */
export function shortName(name: string | null): string | null {
  return name?.replace(/@.*$/, "") || null;
}
