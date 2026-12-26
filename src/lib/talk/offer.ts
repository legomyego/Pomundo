import type { DiaryEntry } from "@/lib/diary/types";
import type { FoodIndex } from "@/lib/foods/all-foods";
import { dishRecipeId, isDish } from "@/lib/foods/kinds";
import { FOOD_STATES, type Food, type FoodState } from "@/lib/foods/types";
import { MAX_DISH_GRAMS, MAX_PORTION_GRAMS, MAX_SERVINGS } from "@/lib/max-amounts";
import { round2 } from "@/lib/numbers";
import type { Macros } from "@/lib/nutrition";
import type { Portion } from "@/lib/planner/portion";
import { recipeFacts } from "@/lib/recipes/calc";
import { findRecipe } from "@/lib/recipes/find";
import type { Recipe, RecipeInput } from "@/lib/recipes/types";
import type { AppData } from "@/lib/store/data";

// Food that one person offers to another. It is a copy with everything needed to use it: what the author
// changes or deletes later does not reach it. It is kept in the message as JSON.

export type OfferFood = Omit<Food, "createdAt">;

/** КБЖУ is for the whole line. */
export type OfferItem = Macros & {
  name: string | null;
  grams: number | null;
  state: FoodState | null;
  /** One of `foods`. */
  foodId: string | null;
  /** A place in `recipes`. */
  recipe: number | null;
};

export type Offer = {
  v: 1;
  kind: "food" | "meal" | "recipe";
  name: string;
  items: OfferItem[];
  /** The products of the items and of the recipes. */
  foods: OfferFood[];
  recipes: RecipeInput[];
};

/** Less than in the database, which counts the spaces of JSON too. */
const MAX_OFFER_CHARS = 45_000;
export const isTooBig = (offer: Offer) => JSON.stringify(offer).length > MAX_OFFER_CHARS;

/** A line of the diary, of a template, or food that was just picked. */
export type Offerable = Pick<DiaryEntry, "note" | "foodId" | "recipeId" | "grams" | "state"> & Macros;

type Recipes = Pick<AppData, "recipes" | "planRecipes">;

export function makeOffer(name: string, lines: Offerable[], foods: FoodIndex, data: Recipes): Offer {
  const used = new Map<string, OfferFood>();
  const recipes: Recipe[] = [];

  function addFood(id: string): string | null {
    const food = foods.get(id);
    if (!food) return null;
    // A dish cooked at home is told by its recipe, which means nothing to somebody else.
    const copy: OfferFood & { createdAt?: string } = { ...food };
    delete copy.createdAt;
    used.set(id, dishRecipeId(food) ? { ...copy, sourceRef: null } : copy);
    return id;
  }
  /** null = a part of the dish is not known here, so it cannot be cooked by this copy. */
  function addRecipe(recipe: Recipe): number | null {
    const known = recipes.indexOf(recipe);
    if (known >= 0) return known;
    if (recipe.items.length === 0 || recipe.items.some((i) => !foods.has(i.foodId))) return null;
    recipe.items.forEach((i) => addFood(i.foodId));
    return recipes.push(recipe) - 1;
  }

  const items = lines.map((line): OfferItem => {
    const food = line.foodId ? foods.get(line.foodId) : undefined;
    const recipe = findRecipe(data, line.recipeId ?? (food && dishRecipeId(food)));
    const place = recipe && line.grams ? addRecipe(recipe) : null;
    // A dish from the stock was weighed after cooking: its grams become those of the recipe.
    const serving = !line.recipeId && food?.pieceGrams;
    const ratio = place !== null && serving ? recipeFacts(recipes[place], foods).servingGrams / serving : 1;
    return {
      name: line.note?.trim().slice(0, MAX_NAME) || null,
      grams: line.grams ? round2(line.grams * ratio) : null,
      state: line.state ?? null,
      foodId: place === null && line.grams && line.foodId ? addFood(line.foodId) : null,
      recipe: place,
      kcal: round2(line.kcal),
      protein: round2(line.protein),
      fat: round2(line.fat),
      carbs: round2(line.carbs),
    };
  });

  const [only] = items;
  return {
    v: 1,
    kind: items.length > 1 ? "meal" : only?.recipe != null ? "recipe" : only?.foodId ? "food" : "meal",
    name: name.slice(0, MAX_NAME),
    items,
    foods: [...used.values()],
    recipes: recipes.map(({ name, servings, totalGrams, notes, items }) => ({
      name,
      servings,
      totalGrams,
      notes,
      items,
    })),
  };
}

/** One food or dish with its weight. */
export function offerPortion(portion: Portion, foods: FoodIndex, data: Recipes): Offer {
  const { name, foodId, recipeId, state, ...rest } = portion;
  const line = {
    ...rest,
    note: name,
    foodId: foodId ?? undefined,
    recipeId: recipeId ?? undefined,
    state: state ?? undefined,
  };
  return makeOffer(name, [line], foods, data);
}

// ---------------------------------------------------------------------------
// Reading. The JSON was made by the app of somebody else, so nothing in it is taken on trust: one wrong value
// and the whole offer is refused. The limits are those of the database, or it would refuse the copy later.
// ---------------------------------------------------------------------------
const MAX_NAME = 300;
const MAX_NOTES = 20_000;
const MAX_ROWS = 200;
const ID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

class Wrong extends Error {}

type Raw = Record<string, unknown>;

function record(v: unknown): Raw {
  if (typeof v !== "object" || v === null || Array.isArray(v)) throw new Wrong();
  return v as Raw;
}
function list<T>(v: unknown, read: (row: Raw) => T): T[] {
  if (!Array.isArray(v) || v.length > MAX_ROWS) throw new Wrong();
  return v.map((row) => read(record(row)));
}
function text(v: unknown, max = MAX_NAME): string {
  if (typeof v !== "string" || !v.trim() || v.length > max) throw new Wrong();
  return v;
}
const maybeEmpty = (v: unknown, max?: number): string => (v === "" ? "" : text(v, max));
function number(v: unknown, max: number): number {
  if (typeof v !== "number" || !Number.isFinite(v) || v < 0 || v > max) throw new Wrong();
  return v;
}
/** Zero grams cannot be saved. */
function amount(v: unknown, max: number): number {
  if (number(v, max) < 0.01) throw new Wrong();
  return v as number;
}
function oneOf<T extends string>(v: unknown, values: readonly T[]): T {
  if (!values.includes(v as T)) throw new Wrong();
  return v as T;
}
const maybe = <T>(v: unknown, read: (v: unknown) => T): T | null => (v === null || v === undefined ? null : read(v));

function id(v: unknown): string {
  if (typeof v !== "string" || !ID.test(v)) throw new Wrong();
  return v;
}
const macros = (v: Raw): Macros => ({
  kcal: number(v.kcal, 99_999),
  protein: number(v.protein, 9_999),
  fat: number(v.fat, 9_999),
  carbs: number(v.carbs, 9_999),
});
const nutrient = (v: unknown) => maybe(v, (n) => number(n, 9_999));
const state = (v: unknown) => maybe(v, (s) => oneOf(s, FOOD_STATES));

/** Somebody else's food must not pass for a dish cooked by this user's recipe. */
function notDish(v: unknown): string | null {
  const sourceRef = text(v, 100);
  return isDish({ sourceRef }) ? null : sourceRef;
}

function readOffer(raw: unknown): Offer {
  const offer = record(raw);
  if (offer.v !== 1) throw new Wrong();
  const foods = list(offer.foods, (f): OfferFood => ({
    ...macros(f),
    id: id(f.id),
    name: text(f.name),
    brand: maybe(f.brand, (v) => maybeEmpty(v)),
    barcode: maybe(f.barcode, (v) => text(v, 50)),
    state: state(f.state),
    fiber: nutrient(f.fiber),
    sugar: nutrient(f.sugar),
    salt: nutrient(f.salt),
    packageGrams: maybe(f.packageGrams, (v) => amount(v, 999_999)),
    pieceGrams: maybe(f.pieceGrams, (v) => amount(v, 99_999)),
    source: oneOf(f.source, ["off", "usda", "user"]),
    sourceRef: maybe(f.sourceRef, notDish),
  }));
  const known = new Set(foods.map((f) => f.id));
  const foodId = (v: unknown) => {
    if (!known.has(id(v))) throw new Wrong();
    return v as string;
  };
  const recipes = list(offer.recipes, (r): RecipeInput => {
    const items = list(r.items, (i) => ({ foodId: foodId(i.foodId), grams: amount(i.grams, MAX_DISH_GRAMS) }));
    if (items.length === 0) throw new Wrong();
    return {
      name: text(r.name),
      servings: amount(r.servings, 999),
      totalGrams: maybe(r.totalGrams, (v) => amount(v, 999_999)),
      notes: maybe(r.notes, (v) => maybeEmpty(v, MAX_NOTES)),
      items,
    };
  });
  const items = list(offer.items, (i): OfferItem => {
    const item = {
      ...macros(i),
      name: maybe(i.name, (v) => text(v)),
      grams: maybe(i.grams, (v) => amount(v, MAX_DISH_GRAMS)),
      state: state(i.state),
      foodId: maybe(i.foodId, foodId),
      recipe: maybe(i.recipe, (v) => number(v, recipes.length - 1)),
    };
    const linked = item.foodId !== null || item.recipe !== null;
    if (linked && item.grams === null) throw new Wrong();
    if (item.foodId !== null && item.recipe !== null) throw new Wrong();
    if (item.recipe !== null && !Number.isInteger(item.recipe)) throw new Wrong();
    return item;
  });
  if (items.length === 0) throw new Wrong();
  return { v: 1, kind: oneOf(offer.kind, ["food", "meal", "recipe"]), name: text(offer.name), items, foods, recipes };
}

/** null = not an offer this version of the app understands. */
export function parseOffer(raw: unknown): Offer | null {
  try {
    return readOffer(raw);
  } catch (e) {
    if (e instanceof Wrong) return null;
    throw e;
  }
}

/** How much of an offer is taken: portions, or grams where it is one product or dish. */
export const scaleItem = (item: OfferItem, factor: number): OfferItem => ({
  ...item,
  grams: item.grams === null ? null : round2(item.grams * factor),
  kcal: round2(item.kcal * factor),
  protein: round2(item.protein * factor),
  fat: round2(item.fat * factor),
  carbs: round2(item.carbs * factor),
});

export const isPossible = (items: OfferItem[], factor: number) =>
  factor > 0 &&
  factor <= MAX_SERVINGS &&
  items.every(({ grams }) => grams === null || (grams * factor >= 0.01 && grams * factor <= MAX_PORTION_GRAMS));
