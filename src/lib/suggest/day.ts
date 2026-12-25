import type { DiaryEntry, MealSlot } from "@/lib/diary/types";
import type { FoodIndex } from "@/lib/foods/all-foods";
import type { Food } from "@/lib/foods/types";
import { macrosForGrams, sumMacros, ZERO, type Macros } from "@/lib/nutrition";
import type { PlannedInput } from "@/lib/planner/actions";
import { planStock } from "@/lib/pantry/stock";
import type { Missing } from "@/lib/planner/needs";
import type { PlannedMeal } from "@/lib/planner/types";
import { recipeFacts } from "@/lib/recipes/calc";
import type { Recipe } from "@/lib/recipes/types";
import { missingFor, recipeStock, shareForDay, sources, type DayContext } from "./sources";
import {
  fit,
  fromFood,
  fromRecipe,
  isMainPart,
  possibleShape,
  suggestMeals,
  weights,
  type Portion,
  type SuggestionPart,
} from "./suggest";

// The rest of the day: a meal for every slot that is still empty. The meals share one stock, so the same chicken
// is not served twice, and what is missing is the same as the shopping list will show once the day is planned.

/**
 * `chosen` = the user asked for this food, so it is worth buying more of it.
 * `pinned` = the user chose the grams too, they are not recalculated.
 */
export type DraftPart = SuggestionPart & { chosen?: boolean; pinned?: boolean };
export type DraftMeal = { mealId: string; parts: DraftPart[] };
export type DayOption = {
  key: string;
  meals: DraftMeal[];
  total: Macros;
  /** To buy for the whole day. Empty = everything is at home. */
  missing: Missing[];
  urgent: boolean;
  /** Within 5% of the calories that are left. */
  fits: boolean;
};

const TOLERANCE = 0.05;
const SLACK = 0.25; // Lunch may be this much smaller than its share: dinner makes up for it.
const FIRST_MEALS = 5; // Days are grown from so many different first meals.
const MAX_DAYS = 6;
const SNACK = /перекус|snack|uzkod/i;
const SNACK_WEIGHT = 0.4; // of a full meal

/** Target minus what is eaten and what is already planned for the day. */
export function leftForDay(target: Macros, entries: DiaryEntry[], planned: PlannedMeal[], date: string): Macros {
  const used = sumMacros([
    ...entries.filter((e) => e.date === date),
    ...planned.filter((p) => p.date === date && !p.eaten),
  ]);
  return minus(target, used);
}

/** Meals still to come: empty ones after the last one with food, so that breakfast is not offered in the evening. */
export function mealsToCome(
  meals: MealSlot[],
  entries: DiaryEntry[],
  planned: PlannedMeal[],
  date: string,
): MealSlot[] {
  const eaten = new Set(entries.filter((e) => e.date === date).map((e) => e.mealId));
  const taken = new Set([...eaten, ...planned.filter((p) => p.date === date).map((p) => p.mealId)]);
  const last = meals.findLastIndex((m) => eaten.has(m.id));
  const later = meals.slice(last + 1).filter((m) => !taken.has(m.id));
  return later.length > 0 ? later : meals.filter((m) => !taken.has(m.id));
}

const minus = (a: Macros, b: Macros): Macros => ({
  kcal: a.kcal - b.kcal,
  protein: a.protein - b.protein,
  fat: a.fat - b.fat,
  carbs: a.carbs - b.carbs,
});

const share = (m: Macros, part: number): Macros => ({
  kcal: Math.max(m.kcal, 0) * part,
  protein: Math.max(m.protein, 0) * part,
  fat: Math.max(m.fat, 0) * part,
  carbs: Math.max(m.carbs, 0) * part,
});

const weightOf = (meal: MealSlot) => (meal.key === "snack" || SNACK.test(meal.name ?? "") ? SNACK_WEIGHT : 1);

const near = (total: Macros, target: Macros) => Math.abs(total.kcal - target.kcal) <= target.kcal * TOLERANCE;

export const partId = (part: SuggestionPart): string => (part.recipe ?? part.food)!.id;
export const mealTotal = (meal: DraftMeal): Macros => sumMacros(meal.parts.map((p) => p.macros));
export const dayTotal = (meals: DraftMeal[]): Macros => sumMacros(meals.map(mealTotal));

const taker = ({ food, recipe, grams }: SuggestionPart) => ({
  foodId: food?.id ?? null,
  recipeId: recipe?.id ?? null,
  grams,
  buy: "portion" as const,
});

const partsOf = (meals: DraftMeal[]) => meals.flatMap((m) => m.parts);

/** What each part lacks at home, meal by meal in the same order as the parts. */
export function dayMissing(context: DayContext, meals: DraftMeal[]): Missing[][][] {
  const flat = missingFor(context, partsOf(meals).map(taker));
  let from = 0;
  return meals.map(({ parts }) => flat.slice(from, (from += parts.length)));
}

/** One line per product. */
export function mergeMissing(missing: Missing[]): Missing[] {
  const grams = new Map<string, number>();
  for (const m of missing) grams.set(m.foodId, (grams.get(m.foodId) ?? 0) + m.grams);
  return [...grams].map(([foodId, g]) => ({ foodId, grams: Math.ceil(g) }));
}

/** Foods and dishes the day already has, so that dinner is not the lunch once more. */
function eatenThatDay({ data, date }: DayContext, meals: DraftMeal[]): Set<string> {
  const rows = [...data.entries, ...data.planned].filter((r) => r.date === date);
  const ids = rows.flatMap((r) => [r.foodId, r.recipeId]).filter((id) => typeof id === "string");
  return new Set([...ids, ...partsOf(meals).map(partId)]);
}

/**
 * What the user eats only at breakfast, or never at breakfast. Breakfast is the first meal of the day; between the
 * others there is no difference. Dry and cooked oats are the same oats, so foods go by name.
 */
function unusualFor(mealId: string, { data, foods }: DayContext): Set<string> {
  const isFirst = (id: string) => id === data.meals[0]?.id;
  const nameOf = (r: Pick<DiaryEntry, "foodId" | "recipeId">) =>
    r.recipeId ?? (r.foodId ? foods.get(r.foodId)?.name : undefined);
  const here = new Set<string>();
  const elsewhere = new Set<string>();
  for (const e of data.entries) {
    const name = nameOf(e);
    if (name) (isFirst(e.mealId) === isFirst(mealId) ? here : elsewhere).add(name);
  }
  const unusual = new Set([...elsewhere].filter((name) => !here.has(name)));
  return new Set([
    ...data.recipes.filter((r) => unusual.has(r.id)).map((r) => r.id),
    ...[...foods.values()].filter((f) => unusual.has(f.name)).map((f) => f.id),
  ]);
}

/** Breakfast and snacks are made of anything, the rest of the meals have a shape. */
function shapeFor(mealId: string, { data, shape }: DayContext) {
  const index = data.meals.findIndex((m) => m.id === mealId);
  return index > 0 && weightOf(data.meals[index]) === 1 ? shape : undefined;
}

function suggestNext(
  context: DayContext,
  mealId: string,
  others: DraftMeal[],
  target: Macros,
  shop: boolean,
  slack = TOLERANCE,
) {
  const { left } = shareForDay(context, partsOf(others).map(taker));
  const found = sources(context, left, shop);
  const shape = shapeFor(mealId, context);
  return suggestMeals({
    target,
    ...found,
    // Pasta with cheese is no dinner just because there is no meat at home: that is what the shop is for.
    shape: shape && possibleShape(shape, shop ? found.foods : sources(context, left, true).foods),
    repeats: eatenThatDay(context, others),
    unusual: unusualFor(mealId, context),
    slack,
  });
}

/** How many times the main thing of one meal comes back in another. */
function repeated(meals: DraftMeal[]): number {
  const ids = partsOf(meals).filter(isMainPart).map(partId);
  return ids.length - new Set(ids).size;
}

/** Days for the calories that are left: first those from the stock alone, then those with something to buy. */
export function suggestDay(context: DayContext, slots: MealSlot[], left: Macros): DayOption[] {
  if (slots.length === 0 || left.kcal <= 0) return [];
  const [firstSlot, ...restSlots] = slots;
  const weight = (from: MealSlot[]) => from.reduce((sum, m) => sum + weightOf(m), 0);
  const targetOf = (slot: MealSlot, waiting: MealSlot[], done: DraftMeal[]) =>
    share(minus(left, dayTotal(done)), weightOf(slot) / weight([slot, ...waiting]));

  const days = new Map<string, DayOption>();
  for (const shop of [false, true]) {
    const served = new Set<string>(); // Later meals of the other days, to offer different ones.
    const slackOf = (waiting: MealSlot[]) => (waiting.length > 0 ? SLACK : TOLERANCE);
    const target = targetOf(firstSlot, restSlots, []);
    const firsts = suggestNext(context, firstSlot.id, [], target, shop, slackOf(restSlots)).slice(0, FIRST_MEALS);
    for (const first of firsts) {
      const meals: DraftMeal[] = [{ mealId: firstSlot.id, parts: first.parts }];
      let urgent = first.urgent;
      for (const [i, slot] of restSlots.entries()) {
        const waiting = restSlots.slice(i + 1);
        const found = suggestNext(context, slot.id, meals, targetOf(slot, waiting, meals), shop, slackOf(waiting));
        const next = found.find((s) => !served.has(s.key)) ?? found[0];
        if (!next) break;
        served.add(next.key);
        urgent ||= next.urgent;
        meals.push({ mealId: slot.id, parts: next.parts });
      }
      if (meals.length < slots.length) continue;
      const key = meals.map((m) => m.parts.map(partId).join("|")).join("/");
      if (days.has(key)) continue;
      const total = dayTotal(meals);
      const missing = mergeMissing(dayMissing(context, meals).flat(2));
      days.set(key, { key, meals, total, missing, urgent, fits: near(total, left) });
    }
  }
  const order = (d: DayOption) => (d.fits ? 0 : 2) + (d.missing.length > 0 ? 1 : 0);
  const effort = (d: DayOption) => d.missing.length + 2 * repeated(d.meals);
  return [...days.values()]
    .sort((a, b) => order(a) - order(b) || effort(a) - effort(b))
    .slice(0, MAX_DAYS);
}

/** Other plates for one meal of the day; the rest of the day stays as it is. */
export function otherMeals(context: DayContext, meals: DraftMeal[], mealId: string, left: Macros): DraftPart[][] {
  const others = meals.filter((m) => m.mealId !== mealId);
  const target = share(minus(left, dayTotal(others)), 1);
  if (target.kcal <= 0) return [];
  const now = meals.find((m) => m.mealId === mealId)?.parts.map(partId).join("|");
  const found = new Map(
    [false, true]
      .flatMap((shop) => suggestNext(context, mealId, others, target, shop))
      .filter((s) => s.key !== now)
      .reverse() // The first of two equal ones wins: it is the one from the stock.
      .map((s) => [s.key, s.parts]),
  );
  return [...found.values()].reverse();
}

/** How far the grams of a part may go. Nothing the user did not ask for has to be bought because of it. */
function portionOf(part: DraftPart, mealId: string, context: DayContext, others: DraftMeal[]): Portion {
  const { food, recipe, grams, chosen } = part;
  const { left } = shareForDay(context, partsOf(others).map(taker));
  const fixed = { per100: ZERO, min: grams, max: grams, step: 1 };
  if (recipe) {
    const { per100, servingGrams } = recipeFacts(recipe, context.foods);
    const { gramsMax, toBuy } = recipeStock(recipe, left, context);
    const input = { recipe, per100, servingGrams, gramsMax, urgent: false };
    const atHome = !chosen && toBuy(grams) === 0;
    return (atHome && fromRecipe(input)) || fromRecipe({ ...input, toBuy }) || { ...fixed, per100 };
  }
  // Cooked rice may come from the dry one at home.
  const plan = planStock(food!, 100, left, context.foods);
  const gramsLeft = plan && plan.grams > 0 ? (plan.item.gramsLeft * 100) / plan.grams : 0;
  const input = { food: food!, gramsLeft, urgent: false };
  const extras = shapeFor(mealId, context) !== undefined;
  const atHome = !chosen && grams - gramsLeft < 1;
  const portion = (atHome && fromFood(input, extras)) || fromFood({ ...input, canBuy: true }, extras);
  return portion || { ...fixed, per100: food! };
}

/** The grams of a meal once more, for these calories. */
function refit(context: DayContext, meal: DraftMeal, others: DraftMeal[], target: Macros): DraftMeal {
  const free = meal.parts.filter((p) => !p.pinned);
  if (free.length === 0) return meal;
  const pinned = sumMacros(meal.parts.filter((p) => p.pinned).map((p) => p.macros));
  const rest = share(minus(target, pinned), 1);
  const portions = free.map((p) => portionOf(p, meal.mealId, context, others));
  const grams = fit(portions, rest, weights(rest));
  const fitted = new Map(
    free.map((p, i) => [p, { ...p, grams: grams[i], macros: macrosForGrams(portions[i].per100, grams[i]) }]),
  );
  return { ...meal, parts: meal.parts.map((p) => fitted.get(p) ?? p) };
}

/**
 * The user replaced, added or removed something in one meal. Its other grams are fitted to what the rest of the
 * day leaves for it; the other meals change only when that is not enough.
 */
export function settle(context: DayContext, meals: DraftMeal[], mealId: string, left: Macros): DraftMeal[] {
  let day = meals;
  for (const id of [mealId, ...meals.map((m) => m.mealId).filter((id) => id !== mealId)]) {
    if (id !== mealId && near(dayTotal(day), left)) break;
    const others = day.filter((m) => m.mealId !== id);
    const target = share(minus(left, dayTotal(others)), 1);
    day = day.map((m) => (m.mealId === id ? refit(context, m, others, target) : m));
  }
  return day;
}

/** A food or a dish the user picked. Without grams they are fitted by settle(). */
export function draftPart(
  from: { food: Food } | { recipe: Recipe },
  grams: number | null,
  foods: FoodIndex,
): DraftPart {
  const food = "food" in from ? from.food : null;
  const recipe = "recipe" in from ? from.recipe : null;
  const facts = recipe && recipeFacts(recipe, foods);
  const amount = grams ?? facts?.servingGrams ?? food?.pieceGrams ?? 100;
  const macros = macrosForGrams(facts?.per100 ?? food!, amount);
  return { food, recipe, grams: amount, macros, chosen: true, pinned: grams !== null };
}

/** Rows for the plan. What they lack goes on the shopping list by itself, see planner/needs.ts. */
export const toPlan = (meals: DraftMeal[], date: string): PlannedInput[] =>
  meals.flatMap(({ mealId, parts }) =>
    parts.map((part) => ({
      ...part.macros,
      date,
      mealId,
      name: (part.recipe ?? part.food)!.name,
      foodId: part.recipe ? null : part.food!.id,
      recipeId: part.recipe?.id ?? null,
      grams: part.grams,
      state: part.food?.state ?? null,
      buy: "portion" as const,
    })),
  );
