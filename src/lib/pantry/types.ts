export type MoveReason = "purchase" | "eaten" | "discarded" | "adjustment";

/** A food in the stock at home. There is at most one per food. */
export type PantryItem = {
  id: string;
  foodId: string;
  /** Changes only through moves, here as well as in the database. */
  gramsLeft: number;
  packageGrams: number | null;
  /** When to buy more. null = 20% of the package, 0 = never. */
  lowThresholdGrams: number | null;
  /** Best-before dates, see expiry.ts. Missing = no dates. */
  batches?: Batch[];
  createdAt: string; // ISO
};

/** A part of the stock with its own date. It is eaten up when the stock comes down to `floor` grams. */
export type Batch = { date: string | null; floor: number };

/** One change of the stock. Moves are never edited; a mistake is fixed by another move. */
export type PantryMove = {
  id: string;
  itemId: string;
  deltaGrams: number;
  reason: MoveReason;
  diaryEntryId: string | null;
  /** Paid for the whole purchase, in cents. */
  priceCents: number | null;
  /** Who did it. null = not saved yet, or that person has deleted the account. */
  userId: string | null;
  createdAt: string; // ISO
};
