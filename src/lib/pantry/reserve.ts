"use client";

import type { Person, Reservation } from "@/lib/household/types";
import { newId } from "@/lib/ids";
import { round2 } from "@/lib/numbers";
import type { AppData, Change } from "@/lib/store/data";
import { change, getData } from "@/lib/store/store";
import type { StockUse } from "@/lib/diary/types";
import type { PantryItem } from "./types";

export function reservedGrams(itemId: string, reservations: Reservation[]): number {
  return round2(reservations.reduce((sum, r) => (r.itemId === itemId ? sum + r.grams : sum), 0));
}

/** The stock without what is set aside for dishes. */
export function freeStock({ pantry, reservations }: Pick<AppData, "pantry" | "reservations">): PantryItem[] {
  if (reservations.length === 0) return pantry;
  return pantry.map((i) => ({ ...i, gramsLeft: Math.max(round2(i.gramsLeft - reservedGrams(i.id, reservations)), 0) }));
}

/** Everything set aside for one dish. */
export type PlannedDish = {
  key: string;
  label: string | null;
  plannedFor: string | null;
  person: Person | null;
  parts: Reservation[];
};

export function plannedDishes({ reservations, people }: Pick<AppData, "reservations" | "people">): PlannedDish[] {
  const dishes = new Map<string, PlannedDish>();
  for (const r of reservations) {
    const key = [r.recipeId ?? r.label, r.plannedFor, r.userId].join("|");
    const dish = dishes.get(key);
    if (dish) dish.parts.push(r);
    else {
      const person = people?.find((p) => p.id === r.userId) ?? null;
      dishes.set(key, { key, label: r.label, plannedFor: r.plannedFor, person, parts: [r] });
    }
  }
  return [...dishes.values()].sort((a, b) => (a.plannedFor ?? "").localeCompare(b.plannedFor ?? ""));
}

export const reserveActions = {
  reserve(uses: StockUse[], dish: Pick<Reservation, "recipeId" | "label" | "plannedFor">): void {
    change(
      ...uses.map(({ itemId, grams }): Change => ({
        kind: "reservation",
        op: "put",
        value: {
          ...dish,
          id: newId(),
          itemId,
          grams: round2(grams),
          userId: getData().ownerId,
          createdAt: new Date().toISOString(),
        },
      })),
    );
  },

  cancel(dish: PlannedDish): void {
    change(...dish.parts.map(({ id }): Change => ({ kind: "reservation", op: "delete", id })));
  },
};

/** What was used up by an entry or a cooking, while the page is open: undoing it sets the products aside again. */
const spent = new Map<string, Reservation[]>();

/**
 * The dish is being eaten: what was set aside for it is used up by the same amount, the earliest plan first.
 * `key` is for restoreReservations().
 */
export function spendReservations(recipeId: string, uses: StockUse[], key: string): Change[] {
  spent.delete(key);
  return addSpentReservations(recipeId, uses, key);
}

/** The same when more of the dish was eaten than written down at first. */
export function addSpentReservations(recipeId: string, uses: StockUse[], key: string): Change[] {
  const planned = getData()
    .reservations.filter((r) => r.recipeId === recipeId)
    .sort((a, b) => (a.plannedFor ?? "").localeCompare(b.plannedFor ?? ""));
  const used: Reservation[] = [];
  const changes = uses.flatMap(({ itemId, grams }) => {
    let rest = grams;
    return planned
      .filter((r) => r.itemId === itemId)
      .flatMap((r): Change[] => {
        if (rest <= 0) return [];
        const left = round2(r.grams - rest);
        rest = round2(rest - r.grams);
        // Rounding leaves crumbs that nobody will ever cook.
        const isUp = left < 1;
        used.push({ ...r, grams: isUp ? r.grams : round2(r.grams - left) });
        return isUp
          ? [{ kind: "reservation", op: "delete", id: r.id }]
          : [{ kind: "reservation", op: "put", value: { ...r, grams: left } }];
      });
  });
  if (used.length > 0) spent.set(key, [...(spent.get(key) ?? []), ...used]);
  return changes;
}

/** Sets aside again what these entries or cookings used up. */
export function restoreReservations(keys: string[]): Change[] {
  const grams = new Map(getData().reservations.map((r) => [r.id, r.grams]));
  return keys.flatMap((key) => {
    const used = spent.get(key) ?? [];
    spent.delete(key);
    return used.map((r): Change => {
      const total = round2((grams.get(r.id) ?? 0) + r.grams);
      grams.set(r.id, total);
      return { kind: "reservation", op: "put", value: { ...r, grams: total } };
    });
  });
}
