"use client";

import type { FoodIndex } from "@/lib/foods/all-foods";
import { isCorrectionOf } from "@/lib/foods/kinds";
import type { Food } from "@/lib/foods/types";
import { newId } from "@/lib/ids";
import { MAX_STOCK_GRAMS } from "@/lib/max-amounts";
import { round2 } from "@/lib/numbers";
import type { Change } from "@/lib/store/data";
import { change, getData, resolveId } from "@/lib/store/store";
import type { StockUse } from "@/lib/diary/types";
import { withBatch, withDate } from "./expiry";
import { pantryItemId } from "./ids";
import { isUnknownAmount, UNKNOWN_GRAMS, wasTakenOff } from "./stock";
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

/** Changes that take eaten food out of the stock. An unknown amount stays unknown. */
export function eat(uses: StockUse[], diaryEntryId: string): Change[] {
  return uses.flatMap(({ itemId, grams }) => {
    const item = getData().pantry.find((i) => i.id === resolveId(itemId));
    const taken = Math.min(round2(grams), item?.gramsLeft ?? 0);
    return item && taken > 0 && !isUnknownAmount(item)
      ? [move({ itemId: item.id, deltaGrams: -taken, reason: "eaten", diaryEntryId })]
      : [];
  });
}

/** What was taken for these diary entries and goes back when they are deleted. An entry that is gone gave it back. */
export function returnedUses(entryIds: string[]): StockUse[] {
  const wanted = new Set(entryIds);
  const { moves, pantry, entries } = getData();
  const ids = new Set(entries.flatMap((e) => (wanted.has(e.id) ? [e.id] : [])));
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

/** The stock item of this food, or of the same product before or after its data was corrected. */
function findItem(food: Food, foods: FoodIndex): PantryItem | undefined {
  const { pantry } = getData();
  const id = resolveId(food.id);
  return pantry.find((i) => i.foodId === id) ?? pantry.find((i) => isCorrectionOf(foods.get(i.foodId), food));
}

/** The item as it is once `grams` more of the food are there. The grams themselves come with a move. */
function withMore(
  food: Food,
  existing: PantryItem | undefined,
  more: { grams: number; packageGrams: number | null; bestBefore: string | null },
): PantryItem {
  const foodId = existing?.foodId ?? resolveId(food.id);
  const gramsLeft = existing?.gramsLeft ?? 0;
  return {
    id: existing?.id ?? pantryItemId(getData().profile.householdId, foodId),
    foodId,
    gramsLeft,
    packageGrams: more.packageGrams,
    // Back after it was removed from the stock: watch it again. What is still there was not removed.
    lowThresholdGrams: existing && (gramsLeft > 0 || !wasTakenOff(existing)) ? existing.lowThresholdGrams : null,
    batches: withBatch({ gramsLeft, batches: existing?.batches }, more.grams, more.bestBefore),
    createdAt: existing?.createdAt ?? new Date().toISOString(),
  };
}

export const pantryActions = {
  buy({ food, grams, packageGrams, priceCents, bestBefore }: Purchase, foods: FoodIndex): void {
    const existing = findItem(food, foods);
    // The remainder of the old package was not known. From now on the new one is counted.
    const unknown = existing !== undefined && isUnknownAmount(existing);
    const base = unknown ? { ...existing, gramsLeft: 0, batches: [] } : existing;
    const item = withMore(food, base, { grams, packageGrams, bestBefore });
    change(
      ...(unknown ? [move({ itemId: item.id, deltaGrams: -existing.gramsLeft, reason: "adjustment" })] : []),
      { kind: "pantryItem", op: "put", value: item },
      move({ itemId: item.id, deltaGrams: grams, reason: "purchase", priceCents }),
    );
  },

  /**
   * It was at home already, so it is not a purchase and does not count as spending.
   * grams: null = an opened package, nobody knows how much is left.
   */
  have(items: { food: Food; grams: number | null; packageGrams: number | null }[], foods: FoodIndex): void {
    change(
      ...items.flatMap(({ food, grams: known, packageGrams: typed }): Change[] => {
        const existing = findItem(food, foods);
        const grams = known ?? UNKNOWN_GRAMS;
        const packageGrams = typed ?? existing?.packageGrams ?? food.packageGrams;
        const item = withMore(food, existing, { grams, packageGrams, bestBefore: null });
        return [
          { kind: "pantryItem", op: "put", value: item },
          move({ itemId: item.id, deltaGrams: round2(grams), reason: "adjustment" }),
        ];
      }),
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

  /** Nobody knows any more how much is left. */
  forgetAmount(item: PantryItem): void {
    pantryActions.correct(item, UNKNOWN_GRAMS);
  },

  discard(item: PantryItem, grams: number): void {
    const taken = Math.min(grams, item.gramsLeft);
    if (taken > 0) change(move({ itemId: item.id, deltaGrams: -taken, reason: "discarded" }));
  },

  setPackage(item: PantryItem, packageGrams: number): void {
    change({ kind: "pantryItem", op: "put", value: { ...item, packageGrams } });
  },

  /** null = 20% of the package, 0 = never remind. */
  setThreshold(item: PantryItem, lowThresholdGrams: number | null): void {
    // An item without a package and without reminders counts as removed, see wasTakenOff(). So the most that was
    // brought home at once becomes the package.
    const amounts = [item.gramsLeft, ...getData().moves.flatMap((m) => (m.itemId === item.id ? [m.deltaGrams] : []))];
    const most = Math.max(0, ...amounts.filter((grams) => grams <= MAX_STOCK_GRAMS));
    const packageGrams = item.packageGrams ?? (lowThresholdGrams === 0 && most > 0 ? most : null);
    change({ kind: "pantryItem", op: "put", value: { ...item, lowThresholdGrams, packageGrams } });
  },

  /** Date of what has to be eaten first, null = no date. */
  setBestBefore(item: PantryItem, date: string | null): void {
    change({ kind: "pantryItem", op: "put", value: { ...item, batches: withDate(item, date) } });
  },

  /** The user does not want to see this food among those that are not at home. */
  hide(food: Food, foods: FoodIndex): void {
    const item = findItem(food, foods) ?? withMore(food, undefined, { grams: 0, packageGrams: null, bestBefore: null });
    pantryActions.remove(item);
  },

  /** Takes the food off the list. Its history stays for prices. */
  remove(item: PantryItem): void {
    change(
      ...(item.gramsLeft > 0 ? [move({ itemId: item.id, deltaGrams: -item.gramsLeft, reason: "adjustment" })] : []),
      { kind: "pantryItem", op: "put", value: { ...item, lowThresholdGrams: 0, packageGrams: null } },
    );
  },
};
