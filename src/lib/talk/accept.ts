"use client";

import { createStore } from "@/lib/browser-store";
import { copyEntries } from "@/lib/diary/copy";
import { diaryActions } from "@/lib/diary/local-store";
import type { FoodIndex } from "@/lib/foods/all-foods";
import { findFoodByBarcode } from "@/lib/foods/local-store";
import type { Food } from "@/lib/foods/types";
import { stableId } from "@/lib/ids";
import { plannerActions } from "@/lib/planner/actions";
import type { Missing, StockTaker } from "@/lib/planner/needs";
import type { Recipe } from "@/lib/recipes/types";
import { shoppingActions } from "@/lib/shopping/actions";
import type { ShoppingItem } from "@/lib/shopping/types";
import type { AppData } from "@/lib/store/data";
import { batch, change, getData } from "@/lib/store/store";
import type { Offer, OfferItem } from "./offer";
import { setAccepted } from "./remote";

// Using an offer. Nothing of it is saved until then; what is saved is the user's own copy.

/** An offer with the ids that its products and dishes have, or would have, in the data of this user. */
export type OwnOffer = {
  offer: Offer;
  items: (OfferItem & { recipeId: string | null })[];
  /** Everything the app knows and what came with the offer. */
  foods: FoodIndex;
  recipes: Recipe[];
  /** Products the user does not have yet, by id. */
  newFoods: ReadonlyMap<string, Food>;
};

/** Changes nothing. `message` is where the offer is: the same dish is not saved twice from it. */
export function ownOffer(
  offer: Offer,
  message: { id: string; at: string },
  ownerId: string | null,
  known: FoodIndex,
): OwnOffer {
  const createdAt = new Date(message.at).toISOString();
  const foods = new Map(known);
  const newFoods = new Map<string, Food>();
  const ids = new Map<string, string>();
  for (const food of offer.foods) {
    const own = known.get(food.id) ?? (food.barcode ? findFoodByBarcode(food.barcode) : null);
    // Another id for other numbers: the author may have corrected the product since the last offer.
    const id =
      own?.id ??
      stableId(["offer", ownerId, food.id, food.name, food.kcal, food.protein, food.fat, food.carbs].join("|"));
    ids.set(food.id, id);
    if (own || known.has(id)) continue;
    const copy = { ...food, id, createdAt };
    foods.set(id, copy);
    newFoods.set(id, copy);
  }
  const recipes = offer.recipes.map((recipe, i) => ({
    ...recipe,
    id: stableId(["offer", ownerId, message.id, i].join("|")),
    createdAt,
    items: recipe.items.map((item) => ({ ...item, foodId: ids.get(item.foodId)! })),
  }));
  const items = offer.items.map((item) => ({
    ...item,
    foodId: item.foodId && ids.get(item.foodId)!,
    recipeId: item.recipe === null ? null : recipes[item.recipe].id,
  }));
  return { offer, items, foods, recipes, newFoods };
}

const isSaved = (recipe: Recipe, data: Pick<AppData, "recipes">) => data.recipes.some((r) => r.id === recipe.id);

/** The data of the user with the dishes of the offer among the recipes, to see what is at home for them. */
export const withOffer = (data: AppData, own: OwnOffer): AppData => ({
  ...data,
  recipes: [...data.recipes, ...own.recipes.filter((r) => !isSaved(r, data))],
});

export const areRecipesSaved = (own: OwnOffer, data: AppData) => own.recipes.every((r) => isSaved(r, data));

/** What the lines take from the stock and from the shop. Only totals = nothing. */
export const takersOf = (items: OwnOffer["items"]): StockTaker[] =>
  items.flatMap(({ foodId, recipeId, grams }) =>
    grams !== null && (foodId || recipeId) ? [{ foodId, recipeId, grams, buy: "portion" as const }] : [],
  );

/** A plan is made of weights. */
export const canPlanOffer = (offer: Offer) => offer.items.every((i) => i.grams !== null);

function saveFoods(own: OwnOffer, ids: (string | null)[]) {
  const wanted = [...new Set(ids)].flatMap((id) => (id && own.newFoods.get(id)) || []);
  change(...wanted.map((value) => ({ kind: "food" as const, op: "put" as const, value })));
}

/** Those saved from this offer before are left as they are: the user may have changed them. */
function saveRecipes(own: OwnOffer): Recipe[] {
  const fresh = own.recipes.filter((r) => !isSaved(r, getData()));
  saveFoods(
    own,
    fresh.flatMap((r) => r.items.map((i) => i.foodId)),
  );
  change(...fresh.map((value) => ({ kind: "recipe" as const, op: "put" as const, value })));
  return fresh;
}

type Place = { date: string; mealId: string };

export const offerActions = {
  toDiary(message: string, own: OwnOffer, items: OwnOffer["items"], place: Place): void {
    const entries = batch(() => {
      saveFoods(
        own,
        items.map((i) => i.foodId),
      );
      const lines = items.map(({ name, grams, state, foodId, recipeId, ...macros }) => ({
        kcal: macros.kcal,
        protein: macros.protein,
        fat: macros.fat,
        carbs: macros.carbs,
        note: name,
        ...(foodId && { foodId }),
        ...(recipeId && { recipeId }),
        ...(grams !== null && { grams }),
        ...(state && { state }),
      }));
      return copyEntries(lines, { ...place, fromStock: true }, own.foods, withOffer(getData(), own));
    });
    remember(message, { ...usesOf(message), entries });
  },

  /** What is missing at home gets on the shopping list by itself, like for any plan. */
  toPlan(message: string, own: OwnOffer, items: OwnOffer["items"], place: Place, unnamed: string): void {
    const planned = batch(() => {
      saveRecipes(own); // The list of what to buy is made of the recipe.
      saveFoods(
        own,
        items.map((i) => i.foodId),
      );
      return plannerActions.add(
        ...items.map(({ name, grams, state, foodId, recipeId, kcal, protein, fat, carbs }) => ({
          ...place,
          name: name ?? unnamed,
          foodId,
          recipeId,
          grams: grams!,
          state,
          buy: "portion" as const,
          kcal,
          protein,
          fat,
          carbs,
        })),
      );
    });
    remember(message, { ...usesOf(message), planned });
  },

  undoDiary(message: string): void {
    diaryActions.deleteEntries(usesOf(message).entries ?? []);
    remember(message, { ...usesOf(message), entries: [] });
  },

  undoPlan(message: string): void {
    plannerActions.delete(...(usesOf(message).planned ?? []));
    remember(message, { ...usesOf(message), planned: [] });
  },

  /** Returns how to undo it. */
  toRecipes(message: string, own: OwnOffer): () => void {
    const saved = batch(() => saveRecipes(own));
    remember(message, { ...usesOf(message), recipes: true });
    return () => {
      change(...saved.map(({ id }) => ({ kind: "recipe" as const, op: "delete" as const, id })));
      remember(message, { ...usesOf(message), recipes: false });
    };
  },

  /** Returns how to undo it. */
  toShopping(own: OwnOffer, missing: Missing[]): () => void {
    const ids = new Set(missing.map((m) => m.foodId));
    const lines = () => getData().shopping.filter((s) => s.foodId && ids.has(s.foodId) && !s.done);
    const before = new Map(lines().map((s): [string, ShoppingItem] => [s.id, s]));
    batch(() => {
      saveFoods(own, [...ids]);
      shoppingActions.addMissing(missing);
    });
    return () =>
      batch(() => {
        for (const { id } of lines()) {
          const old = before.get(id);
          if (old) change({ kind: "shopping", op: "put", value: old });
          else shoppingActions.delete([id]);
        }
      });
  },
};

// ---------------------------------------------------------------------------
// What was done with an offer in this browser, so that it can be taken back.
// ---------------------------------------------------------------------------
type Uses = { entries?: string[]; planned?: string[]; recipes?: boolean };

const MAX_REMEMBERED = 300;
const NONE: Record<string, Uses> = {};
const uses = createStore<Record<string, Uses>>(
  "pomona:offers:v1",
  (saved) => (typeof saved === "object" && saved !== null ? (saved as Record<string, Uses>) : NONE),
  NONE,
);
const usesOf = (message: string): Uses => uses.get()[message] ?? {};

function remember(message: string, next: Uses) {
  const others = Object.entries(uses.get()).filter(([id]) => id !== message);
  uses.set(Object.fromEntries([...others, [message, next]].slice(-MAX_REMEMBERED)));
  const used = Boolean(next.entries?.length || next.planned?.length || next.recipes);
  // Only a mark for the author: without it everything is saved all the same.
  setAccepted(message, used).catch(() => {});
}

/** What of it is still there: the entries may have been deleted in the diary since. */
export function useOfferUses(message: string, data: Pick<AppData, "entries" | "planned">) {
  const { entries = [], planned = [] } = uses.use()[message] ?? {};
  return {
    entries: data.entries.filter((e) => entries.includes(e.id)),
    planned: data.planned.filter((p) => planned.includes(p.id)),
  };
}
