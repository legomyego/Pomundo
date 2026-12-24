import type { Food } from "./types";

// A dish cooked for several days lies in the stock like any other food. It is a food of the cook with the
// КБЖУ of what was cooked, and `sourceRef` tells which recipe it came from.

const DISH = "recipe:";

export const dishRef = (recipeId: string) => `${DISH}${recipeId}`;

/** Cooked at home, not bought. One serving is its `pieceGrams`. */
export const isDish = (food: Partial<Pick<Food, "sourceRef">>): boolean => food.sourceRef?.startsWith(DISH) ?? false;

/** Nobody buys water, and it has no price. */
export const isWater = (food: Pick<Food, "name">): boolean => /^вода(?![а-яё])/i.test(food.name);

/** The same product, one of them corrected by the user: a correction keeps `sourceRef` but gets its own id. */
export const isCorrectionOf = (a: Food | undefined, b: Food): boolean =>
  !!a?.sourceRef && a.sourceRef === b.sourceRef && (a.state ?? null) === (b.state ?? null);
