"use client";

import type { FoodIndex } from "@/lib/foods/all-foods";
import { isCorrectionOf } from "@/lib/foods/kinds";
import type { Food } from "@/lib/foods/types";
import { newId } from "@/lib/ids";
import { round2 } from "@/lib/numbers";
import type { Change } from "@/lib/store/data";
import { change, getData, resolveId } from "@/lib/store/store";
import type { StockUse } from "@/lib/diary/types";
import { withBatch, withDate } from "./expiry";
import { pantryItemId } from "./ids";
import type { PantryItem, PantryMove } from "./types";

type MoveInput = Pick<PantryMove, "itemId" | "deltaGrams" | "reason"> & Partial<PantryMove>;

export function move(input: MoveInput): Change {
  const value: PantryMove = {
    diaryEntryId: null,
    priceCents: null,
    userId: getData().ownerId,
    createdAt: new Date().toISOString(),
    ...input,
    id: newId(),
  };
  return { kind: "move", op: "put", value };
}

/** Changes that take eaten food out of the stock. */
export function eat(uses: StockUse[], diaryEntryId: string): Change[] {
  return uses.flatMap(({ itemId, grams }) => {
    const item = getData().pantry.find((i) => i.id === resolveId(itemId));
    const taken = Math.min(round2(grams), item?.gramsLeft ?? 0);
    return item && taken > 0 ? [move({ itemId: item.id, deltaGrams: -taken, reason: "eaten", diaryEntryId })] : [];
  });
}

/** What was taken for these diary entries and goes back when they are deleted. */
export function returnedUses(entryIds: string[]): StockUse[] {
  const ids = new Set(entryIds);
  const { moves, pantry } = getData();
  const taken = new Map<string, number>();
  for (const m of moves) {
    if (m.diaryEntryId && ids.has(m.diaryEntryId)) {
      taken.set(m.itemId, round2((taken.get(m.itemId) ?? 0) + m.deltaGrams));
    }
  }
  return [...taken]
    .filter(([itemId, delta]) => delta < 0 && pantry.some((i) => i.id === itemId))
    .map(([itemId, delta]) => ({ itemId, grams: -delta }));
}

/** Changes that put back what was taken for diary entries that are being deleted. */
export function putBack(entryIds: string[]): Change[] {
  return returnedUses(entryIds).map(({ itemId, grams }) => move({ itemId, deltaGrams: grams, reason: "adjustment" }));
}

export type Purchase = {
  food: Food;
  grams: number;
  packageGrams: number;
  /** Paid for all of it. */
  priceCents: number | null;
  /** YYYY-MM-DD, null = not written down. */
  bestBefore: string | null;
};

/** remove() leaves no package, unlike "never remind" chosen for a food that is still used. */
const wasTakenOff = (item: PantryItem) => item.lowThresholdGrams === 0 && item.packageGrams === null;

export const pantryActions = {
  buy({ food, grams, packageGrams, priceCents, bestBefore }: Purchase, foods: FoodIndex): void {
    const { pantry, profile } = getData();
    const id = resolveId(food.id);
    const existing =
      pantry.find((i) => i.foodId === id) ?? pantry.find((i) => isCorrectionOf(foods.get(i.foodId), food));
    const item: PantryItem = {
      id: existing?.id ?? pantryItemId(profile.householdId, id),
      foodId: existing?.foodId ?? id,
      gramsLeft: existing?.gramsLeft ?? 0,
      packageGrams,
      // Bought again after it was removed from the stock: watch it again.
      lowThresholdGrams: existing && !wasTakenOff(existing) ? existing.lowThresholdGrams : null,
      batches: withBatch({ gramsLeft: existing?.gramsLeft ?? 0, batches: existing?.batches }, grams, bestBefore),
      createdAt: existing?.createdAt ?? new Date().toISOString(),
    };
    change(
      { kind: "pantryItem", op: "put", value: item },
      move({ itemId: item.id, deltaGrams: grams, reason: "purchase", priceCents }),
    );
  },

  /** null = the price is not known. The purchase itself stays, see purchases.ts. */
  fixPrice(purchase: PantryMove, priceCents: number | null): void {
    if (priceCents === purchase.priceCents) return;
    const { itemId, deltaGrams, createdAt } = purchase;
    change(
      // The new one first: the stock never goes below zero, so the other order could lose some of it.
      move({ itemId, deltaGrams, reason: "purchase", priceCents, createdAt }),
      move({ itemId, deltaGrams: -deltaGrams, reason: "adjustment", priceCents: purchase.priceCents, createdAt }),
    );
  },

  /** The amount on the shelf is different from the amount here. */
  correct(item: PantryItem, gramsLeft: number): void {
    const deltaGrams = round2(gramsLeft - item.gramsLeft);
    if (deltaGrams !== 0) change(move({ itemId: item.id, deltaGrams, reason: "adjustment" }));
  },

  discard(item: PantryItem, grams: number): void {
    const taken = Math.min(grams, item.gramsLeft);
    if (taken > 0) change(move({ itemId: item.id, deltaGrams: -taken, reason: "discarded" }));
  },

  /** null = 20% of the package, 0 = never remind. */
  setThreshold(item: PantryItem, lowThresholdGrams: number | null): void {
    change({ kind: "pantryItem", op: "put", value: { ...item, lowThresholdGrams } });
  },

  /** Date of what has to be eaten first, null = no date. */
  setBestBefore(item: PantryItem, date: string | null): void {
    change({ kind: "pantryItem", op: "put", value: { ...item, batches: withDate(item, date) } });
  },

  /** Takes the food off the list. Its history stays for prices. */
  remove(item: PantryItem): void {
    change(
      ...(item.gramsLeft > 0 ? [move({ itemId: item.id, deltaGrams: -item.gramsLeft, reason: "adjustment" })] : []),
      { kind: "pantryItem", op: "put", value: { ...item, lowThresholdGrams: 0, packageGrams: null } },
    );
  },
};
