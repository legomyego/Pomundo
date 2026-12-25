import { isDairy, isDish, isFruit } from "@/lib/foods/kinds";
import type { Food } from "@/lib/foods/types";
import { round2 } from "@/lib/numbers";
import { macrosForGrams, sumMacros, type Macros } from "@/lib/nutrition";
import type { Recipe } from "@/lib/recipes/types";
import { PARTS, type MealShape } from "./shape";

// Meals for the calories that are left, out of what is at home and, when asked for, of what can be bought.
// Plain search, no AI: try the combinations of 1–4 foods that look like a plate, fit the grams of each, keep
// the closest ones. A whole day is put together of such meals in day.ts.

/** What a food does on a plate. It decides the size of a portion and what goes with what. */
type Role = "dish" | "protein" | "carb" | "vegetable" | "extra" | "fat" | "other";

type Candidate = {
  id: string;
  name: string;
  role: Role;
  per100: Macros;
  /** Grams that make a sensible portion and are in stock. */
  min: number;
  max: number;
  step: number;
  /** Foods of the stock it uses. */
  uses: string[];
  /** Has to be eaten soon. */
  urgent: boolean;
  food: Food | null;
  recipe: Recipe | null;
  /** How many products have to be bought for so many grams. */
  toBuy: (grams: number) => number;
};

export type SuggestionPart = { food: Food | null; recipe: Recipe | null; grams: number; macros: Macros };
export type Suggestion = {
  key: string;
  parts: SuggestionPart[];
  total: Macros;
  /** Uses food that has to be eaten soon. */
  urgent: boolean;
  /** Within 5% of the wanted calories, or within `slack` below them. */
  fits: boolean;
};

export type SuggestInput = {
  target: Macros;
  /** With `canBuy` the portion may be larger than what is left at home, unless that is enough for a fair portion. */
  foods: { food: Food; gramsLeft: number; urgent: boolean; canBuy?: boolean }[];
  /** gramsMax = as much of the dish as the stock is enough for. `toBuy` lets it be more, see Candidate. */
  recipes: {
    recipe: Recipe;
    per100: Macros;
    servingGrams: number;
    gramsMax: number;
    urgent: boolean;
    toBuy?: (grams: number) => number;
  }[];
  /** Ids of foods and recipes that are eaten the same day already: something else goes first. */
  repeats?: ReadonlySet<string>;
  /** Ids of foods and recipes that the user eats at other times of the day, such as porridge at dinner. */
  unusual?: ReadonlySet<string>;
  /** What the meal is made of. Without it cheese and yogurt may be the main thing, as they are at breakfast. */
  shape?: MealShape;
  /** How much smaller than wanted the meal may be, 5% by default. A later meal can make up for it. */
  slack?: number;
};

const TOLERANCE = 0.05;
const NEAR = 0.35; // shown only when nothing fits better
const MAX_RESULTS = 15;
const MAX_PER_ROLE: Record<Role, number> = { dish: 8, protein: 8, carb: 6, vegetable: 5, extra: 5, fat: 2, other: 4 };
/** Of these, places kept for what is not at home, so that a full pantry does not push it out. */
const FOR_SHOP = 2;
/** How many of a kind may be on one plate. */
const ON_PLATE: Record<Role, number> = { dish: 1, protein: 1, carb: 1, vegetable: 2, extra: 2, fat: 1, other: 1 };

/** null = hardly any calories, such as water or salt. `extras` = dairy goes with a meal, it is not the main thing. */
function classify(food: Food, extras: boolean): { role: Role; min: number; max: number } | null {
  const { kcal, protein, fat, carbs } = food;
  if (kcal < 5) return null;
  if (extras && isDairy(food) && carbs * 4 < kcal * 0.6) {
    return kcal > 150 ? { role: "extra", min: 20, max: 80 } : { role: "extra", min: 50, max: 200 };
  }
  if (extras && isFruit(food)) return { role: "other", min: 50, max: 250 };
  const fromFat = (fat * 9) / kcal;
  const fromProtein = (protein * 4) / kcal;
  if (fromFat > 0.7 && kcal > 450) return { role: "fat", min: 5, max: protein > 10 ? 30 : 15 }; // Nuts or oil.
  if (fromProtein >= 0.25 && protein >= 8) {
    return kcal > 270 ? { role: "protein", min: 20, max: 60 } : { role: "protein", min: 80, max: 300 };
  }
  if (kcal <= 60 && protein < 6) return { role: "vegetable", min: 50, max: 250 };
  if (carbs * 4 >= kcal * 0.5) {
    if (food.state === "dry") return { role: "carb", min: 40, max: 120 };
    return kcal > 200 ? { role: "carb", min: 30, max: 100 } : { role: "carb", min: 80, max: 350 };
  }
  return kcal > 270 ? { role: "other", min: 20, max: 60 } : { role: "other", min: 50, max: 250 };
}

const NOTHING_TO_BUY = () => 0;

export function fromFood(
  { food, gramsLeft, urgent, canBuy }: SuggestInput["foods"][number],
  extras: boolean,
): Candidate | null {
  if (isDish(food)) return fromCooked(food, gramsLeft, urgent);
  const kind = classify(food, extras);
  if (!kind) return null;
  const piece = food.pieceGrams && food.pieceGrams <= kind.max ? food.pieceGrams : null;
  const step = piece ?? (kind.max <= 30 ? 5 : 10);
  // What is left of a package is eaten up, even when it is not a round number or a full portion.
  // Nobody goes to the shop for 30 g of rice when there is almost enough of it.
  const most = canBuy && gramsLeft < kind.max * 0.75 ? kind.max : Math.min(kind.max, gramsLeft);
  const max = piece ? Math.floor(most / piece + 0.01) * piece : most;
  const min = Math.min(piece ? Math.ceil(kind.min / piece) * piece : kind.min, max);
  if (max < Math.min(kind.min, 20)) return null;
  const { kcal, protein, fat, carbs } = food;
  return {
    id: food.id,
    name: food.name,
    role: kind.role,
    per100: { kcal, protein, fat, carbs },
    min,
    max,
    step,
    uses: [food.id],
    urgent,
    food,
    recipe: null,
    toBuy: (grams) => (grams - gramsLeft < 1 ? 0 : 1),
  };
}

/** A dish that is already cooked. What is left of it may be less than half a serving. */
function fromCooked(food: Food, gramsLeft: number, urgent: boolean): Candidate | null {
  const { id, name, kcal, protein, fat, carbs, pieceGrams } = food;
  if (kcal <= 0) return null;
  const serving = pieceGrams ?? 300;
  return {
    id,
    name,
    role: "dish",
    per100: { kcal, protein, fat, carbs },
    min: Math.min(serving * 0.5, gramsLeft),
    max: Math.min(serving * 2.5, gramsLeft),
    step: 10,
    uses: [id],
    urgent,
    food,
    recipe: null,
    toBuy: NOTHING_TO_BUY,
  };
}

export function fromRecipe(input: SuggestInput["recipes"][number]): Candidate | null {
  const { recipe, per100, servingGrams, gramsMax, urgent, toBuy } = input;
  const min = servingGrams * 0.5;
  const most = toBuy ? Infinity : gramsMax;
  if (per100.kcal <= 0 || most < min) return null;
  return {
    id: recipe.id,
    name: recipe.name,
    role: "dish",
    per100,
    min,
    max: Math.min(servingGrams * 2.5, most),
    step: 10,
    uses: recipe.items.map((i) => i.foodId),
    urgent,
    food: null,
    recipe,
    toBuy: toBuy ?? NOTHING_TO_BUY,
  };
}

const KEYS = ["kcal", "protein", "fat", "carbs"] as const;

/** How much a miss matters, relative to the target. */
export function weights(target: Macros): Macros {
  // When a macro is already used up for the day, a usual share of it is still forgiven: calories come first.
  const w = (value: number, usual: number, importance: number) => importance / Math.max(value, usual) ** 2;
  return {
    kcal: w(target.kcal, 1, 12),
    protein: w(target.protein, (target.kcal * 0.15) / 4, 2),
    fat: w(target.fat, (target.kcal * 0.25) / 9, 0.6),
    carbs: w(target.carbs, (target.kcal * 0.35) / 4, 0.6),
  };
}

function miss(total: Macros, target: Macros, w: Macros): number {
  return KEYS.reduce((sum, k) => sum + w[k] * (total[k] - target[k]) ** 2, 0);
}

const isMain = ({ role }: Pick<Candidate, "role">) => role === "dish" || role === "protein";

/** What a meal is remembered by: a dish, meat, eggs. Bread and cucumbers may be on the table twice a day. */
export const isMainPart = ({ food, recipe }: SuggestionPart): boolean =>
  recipe !== null || (food !== null && (isDish(food) || classify(food, true)?.role === "protein"));

/** What fit() needs to know about a food. */
export type Portion = Pick<Candidate, "per100" | "min" | "max" | "step">;

const snap = (grams: number, c: Portion) => Math.min(Math.max(Math.round(grams / c.step) * c.step, c.min), c.max);

const totalOf = (plate: Portion[], grams: number[]) =>
  sumMacros(plate.map((c, i) => macrosForGrams(c.per100, grams[i])));

/** Least squares by coordinate descent: each step is the best amount of one food given the others. */
export function fit(plate: Portion[], target: Macros, w: Macros): number[] {
  const grams = plate.map((c) => (c.min + c.max) / 2);
  const per1 = plate.map((c) => KEYS.map((k) => c.per100[k] / 100));
  const weight = KEYS.map((k) => w[k]);
  const down = per1.map((p) => p.reduce((sum, v, k) => sum + weight[k] * v * v, 0));
  // How far each macro is from the target.
  const off = KEYS.map((k, n) => target[k] - per1.reduce((sum, p, i) => sum + p[n] * grams[i], 0));
  for (let round = 0; round < 12; round++) {
    let moved = 0;
    for (let i = 0; i < plate.length; i++) {
      if (down[i] === 0) continue; // Water changes nothing.
      const p = per1[i];
      let up = 0;
      for (let k = 0; k < p.length; k++) up += weight[k] * p[k] * off[k];
      const next = Math.min(Math.max(grams[i] + up / down[i], plate[i].min), plate[i].max);
      const change = next - grams[i];
      for (let k = 0; k < p.length; k++) off[k] -= p[k] * change;
      grams[i] = next;
      moved = Math.max(moved, Math.abs(change));
    }
    if (moved < 0.01) break;
  }
  const rounded = grams.map((g, i) => snap(g, plate[i]));
  // Rounding moves the calories, so one food takes the difference.
  let best = { grams: rounded, miss: miss(totalOf(plate, rounded), target, w) };
  plate.forEach((c, i) => {
    if (c.per100.kcal <= 0) return;
    const off = target.kcal - totalOf(plate, best.grams).kcal;
    const changed = best.grams.map((g, j) => (i === j ? snap(g + (off / c.per100.kcal) * 100, c) : g));
    const m = miss(totalOf(plate, changed), target, w);
    if (m < best.miss) best = { grams: changed, miss: m };
  });
  return best.grams;
}

/** Plates of 1–4 candidates, each once. */
function* plates(candidates: Candidate[]): Generator<Candidate[]> {
  function* extend(plate: Candidate[], from: number): Generator<Candidate[]> {
    if (plate.length > 0) yield plate;
    if (plate.length === 4) return;
    for (let i = from; i < candidates.length; i++) {
      const c = candidates[i];
      if (plate.filter((p) => p.role === c.role).length >= ON_PLATE[c.role]) continue;
      // A cooked dish already has its protein and carbs.
      if (plate[0]?.role === "dish" && (plate.length === 3 || c.role === "protein" || c.role === "carb")) continue;
      if (plate.some((p) => p.name === c.name || p.uses.some((id) => c.uses.includes(id)))) continue;
      yield* extend([...plate, c], i + 1);
    }
  }
  yield* extend([], 0);
}

/** The first ones of each role. What has to be bought keeps a few places, if there is any. */
function shortlist(all: Candidate[]): Candidate[] {
  const groups = new Map<Role, { home: Candidate[]; shop: Candidate[] }>();
  for (const c of all) {
    const group = groups.get(c.role) ?? { home: [], shop: [] };
    groups.set(c.role, group);
    group[c.toBuy(c.min) > 0 ? "shop" : "home"].push(c);
  }
  const chosen = new Set(
    [...groups].flatMap(([role, { home, shop }]) => {
      const kept = home.slice(0, MAX_PER_ROLE[role] - Math.min(shop.length, FOR_SHOP));
      return [...kept, ...shop.slice(0, MAX_PER_ROLE[role] - kept.length)];
    }),
  );
  return all.filter((c) => chosen.has(c));
}

export function suggestMeals(input: SuggestInput): Suggestion[] {
  const { target, foods, recipes, repeats, unusual, shape, slack = TOLERANCE } = input;
  // Urgent food first, so that it is not among those left out when there are many.
  const byUrgency = (a: Candidate, b: Candidate) => Number(b.urgent) - Number(a.urgent);
  const fromStock = foods
    .map((f) => fromFood(f, shape !== undefined))
    .filter((c) => c !== null)
    .filter((c) => !shape || !c.food || !isFruit(c.food)) // Fruit is for breakfast and snacks.
    .filter((c) => !shape || !PARTS.some((p) => p === c.role && shape[p] === "never"))
    .sort(byUrgency);
  const all = [
    ...fromStock.filter((c) => c.role === "dish"),
    ...recipes.map(fromRecipe).filter((c) => c !== null).sort(byUrgency),
    ...fromStock.filter((c) => c.role !== "dish"),
  ];
  // Dishes come first: plates() relies on it.
  const candidates = shortlist(all);

  const w = weights(target);
  const scored: { plate: Candidate[]; grams: number[]; total: Macros; score: number }[] = [];
  const needed = PARTS.filter((p) => shape?.[p] === "always");
  for (const plate of plates(candidates)) {
    // A dish has its own side and protein.
    const lacks = (p: (typeof PARTS)[number]) =>
      !plate.some((c) => c.role === p || (c.role === "dish" && (p === "carb" || p === "protein")));
    if (needed.some(lacks)) continue;
    const most = plate.reduce((sum, c) => sum + (c.per100.kcal * c.max) / 100, 0);
    const least = plate.reduce((sum, c) => sum + (c.per100.kcal * c.min) / 100, 0);
    if (most < target.kcal * (1 - NEAR) || least > target.kcal * (1 + TOLERANCE)) continue;
    const grams = fit(plate, target, w);
    const total = totalOf(plate, grams);
    const off = (total.kcal - target.kcal) / target.kcal;
    if (off > TOLERANCE || off < -NEAR) continue;
    const roles = new Set(plate.map((c) => c.role));
    const plain =
      (plate.length === 1 && !roles.has("dish") ? 0.6 : 0) + // One food is hardly a meal.
      (roles.has("dish") ? -0.3 : 0) +
      (roles.has("vegetable") ? -0.15 : 0) +
      (roles.has("extra") ? -0.15 : 0) +
      (plate.some((c) => c.urgent) ? -0.5 : 0) +
      plate.reduce((sum, c, i) => sum + c.toBuy(grams[i]), 0) * 0.4 + // The less to buy, the better.
      plate.filter((c) => repeats?.has(c.id) && isMain(c)).length * 0.4 +
      plate.filter((c) => unusual?.has(c.id)).length * 0.6 +
      plate.length * 0.05;
    scored.push({ plate, grams, total, score: miss(total, target, w) + plain });
  }

  const fits = (s: (typeof scored)[number]) => {
    const off = (s.total.kcal - target.kcal) / target.kcal;
    return off <= TOLERANCE && off >= -slack;
  };
  const anyFits = scored.some(fits);
  const ranked = scored.filter((s) => !anyFits || fits(s)).sort((a, b) => a.score - b.score);

  // The best plate with food that has to be eaten soon is always the first one.
  const urgent = ranked.findIndex((s) => s.plate.some((c) => c.urgent));
  if (urgent > 0) ranked.unshift(...ranked.splice(urgent, 1));

  // Not five versions of the same plate: the main food differs, or at least half of the foods do.
  const chosen: typeof ranked = [];
  for (const overlap of [0.5, 0.75]) {
    for (const s of ranked) {
      if (chosen.length >= MAX_RESULTS) break;
      const similar = chosen.some((c) => {
        const same = s.plate.filter((p) => c.plate.includes(p)).length;
        return same / Math.max(s.plate.length, c.plate.length) >= overlap;
      });
      if (!similar) chosen.push(s);
    }
    if (chosen.length >= 5) break;
  }

  return chosen.map((s) => ({
    key: s.plate.map((c) => c.id).join("|"),
    parts: s.plate.map((c, i) => ({
      food: c.food,
      recipe: c.recipe,
      grams: round2(s.grams[i]),
      macros: macrosForGrams(c.per100, s.grams[i]),
    })),
    total: s.total,
    urgent: s.plate.some((c) => c.urgent),
    fits: fits(s),
  }));
}

/** The same shape without demands nothing can meet: without a side in stock or in the diary there will be none. */
export function possibleShape(shape: MealShape, foods: SuggestInput["foods"]): MealShape {
  const roles = new Set(foods.map((f) => fromFood(f, true)?.role));
  const rules = PARTS.map((p) => [p, shape[p] === "always" && !roles.has(p) ? "maybe" : shape[p]]);
  return Object.fromEntries(rules) as MealShape;
}

/** What is not eaten on its own. Only a first guess: the user can switch any food on and off. */
const INGREDIENT =
  /^(мука|крахмал|дрожж|сахар|соль|уксус|разрыхлител|желатин|какао|специ|перец ч[её]рный|соус|горчица|кетчуп|водка|пиво|вино)/i;

export const isIngredient = (food: Food) => !isDish(food) && INGREDIENT.test(food.name);
