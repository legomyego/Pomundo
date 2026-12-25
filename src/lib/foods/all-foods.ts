"use client";

import { useMemo } from "react";
import { memoLast } from "@/lib/memo";
import type { AppData } from "@/lib/store/data";
import { useCatalog } from "./catalog";
import type { CatalogFood, Food } from "./types";

export type FoodIndex = ReadonlyMap<string, Food>;

/** Foods to choose from besides the user's own: the shared base and what the family has in stock. */
export function useOtherFoods(data: Pick<AppData, "foods" | "usedFoods"> | null): CatalogFood[] {
  const catalog = useCatalog();
  const own = data?.foods;
  const used = data?.usedFoods;
  return useMemo(() => {
    if (!used?.length) return catalog;
    const barcodes = new Set(own?.map((f) => f.barcode));
    const missing = used.filter((f) => !f.barcode || !barcodes.has(f.barcode));
    return [...catalog, ...missing.map((f) => ({ ...f, terms: null }))];
  }, [catalog, own, used]);
}

const NO_FOODS: Food[] = [];

/** Shared by all the components: there are thousands of foods. */
const buildIndex = memoLast(
  (catalog: Food[], used: Food[], own: Food[]): FoodIndex =>
    new Map([...catalog, ...used, ...own].map((f) => [f.id, f])),
);

/** Every food the app knows by id: shared ones, the user's own and those of the family. */
export const useFoodIndex = (data: Pick<AppData, "foods" | "usedFoods"> | null): FoodIndex =>
  buildIndex(useCatalog(), data?.usedFoods ?? NO_FOODS, data?.foods ?? NO_FOODS);
