import type { PantryMove } from "./types";

// Moves are never edited, so a wrong price is fixed by two more moves with the time of the purchase: the same
// purchase with the right price, and an adjustment that takes the wrong one back. The stock stays as it was.

const at = (m: PantryMove) => `${m.itemId}|${Date.parse(m.createdAt)}`;
const sameAs = (m: PantryMove, grams: number) => `${at(m)}|${grams}|${m.priceCents}`;

/** Moves without the purchases that were taken back and what took them back. */
export function withoutTakenBack(moves: PantryMove[]): PantryMove[] {
  const purchases = new Set(moves.filter((m) => m.reason === "purchase").map(at));
  const takenBack = new Map<string, number>();
  const rest = moves.filter((m) => {
    if (m.reason !== "adjustment" || !purchases.has(at(m))) return true;
    const key = sameAs(m, -m.deltaGrams);
    takenBack.set(key, (takenBack.get(key) ?? 0) + 1);
    return false;
  });
  if (takenBack.size === 0) return moves;
  return rest.filter((m) => {
    const left = m.reason === "purchase" ? (takenBack.get(sameAs(m, m.deltaGrams)) ?? 0) : 0;
    if (left > 0) takenBack.set(sameAs(m, m.deltaGrams), left - 1);
    return left === 0;
  });
}

export const purchases = (moves: PantryMove[]): PantryMove[] =>
  withoutTakenBack(moves).filter((m) => m.reason === "purchase");

/** Cents per gram in the latest purchase with a price, by stock item. */
export function latestPrices(moves: PantryMove[]): Map<string, number> {
  const latest = new Map<string, PantryMove>();
  for (const m of purchases(moves)) {
    if (m.priceCents === null || m.deltaGrams <= 0) continue;
    const other = latest.get(m.itemId);
    if (!other || Date.parse(m.createdAt) >= Date.parse(other.createdAt)) latest.set(m.itemId, m);
  }
  return new Map([...latest].map(([id, m]) => [id, m.priceCents! / m.deltaGrams]));
}
