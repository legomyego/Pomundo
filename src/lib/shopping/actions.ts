"use client";

import { newId } from "@/lib/ids";
import { change, getData, resolveId } from "@/lib/store/store";
import type { ShoppingItem } from "./types";

export const shoppingActions = {
  addText(text: string): void {
    add({ text, foodId: null, grams: null });
  },

  /** A food already on the list gets the new amount instead of a second line. */
  addFood(foodId: string, grams: number | null): void {
    const id = resolveId(foodId);
    const existing = getData().shopping.find((s) => s.foodId === id && !s.done);
    if (existing) change({ kind: "shopping", op: "put", value: { ...existing, grams } });
    else add({ foodId: id, grams, text: null });
  },

  setDone(item: ShoppingItem, done: boolean): void {
    change({ kind: "shopping", op: "put", value: { ...item, done } });
  },

  delete(ids: string[]): void {
    change(...ids.map((id) => ({ kind: "shopping" as const, op: "delete" as const, id })));
  },
};

function add(input: Pick<ShoppingItem, "text" | "foodId" | "grams">) {
  change({
    kind: "shopping",
    op: "put",
    value: { ...input, id: newId(), done: false, createdAt: new Date().toISOString() },
  });
}
