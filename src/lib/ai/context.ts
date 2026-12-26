import { toDateKey } from "@/lib/dates";
import type { MealSlot } from "@/lib/diary/types";
import type { FoodIndex } from "@/lib/foods/all-foods";
import type { Food } from "@/lib/foods/types";
import { DEFAULT_TARGETS, deviation, sumMacros, type Macros } from "@/lib/nutrition";
import { daysToExpiry } from "@/lib/pantry/expiry";
import { isUnknownAmount } from "@/lib/pantry/stock";
import { recipeFacts } from "@/lib/recipes/calc";
import type { Recipe } from "@/lib/recipes/types";
import type { AppData } from "@/lib/store/data";
import { MAX_CONTEXT_CHARS } from "./types";

// What the chat is told about the user: today's diary, the goal, the stock, usual foods and recipes.
// Weight, measurements, names and e-mail are left out: the answers don't need them.

const MAX_STOCK = 60;
const MAX_FOODS = 30;
const MAX_RECIPES = 30;

export type ChatContext = {
  text: string;
  /** Codes of the foods, recipes and meals in the text. */
  foods: ReadonlyMap<string, Food>;
  recipes: ReadonlyMap<string, Recipe>;
  meals: ReadonlyMap<string, string>;
};

const n = (value: number) => String(Math.round(value * 10) / 10);
const macros = (m: Macros) => `${n(m.kcal)}/${n(m.protein)}/${n(m.fat)}/${n(m.carbs)}`;
const words = (m: Macros) => `${n(m.kcal)} kcal, protein ${n(m.protein)}, fat ${n(m.fat)}, carbs ${n(m.carbs)}`;
/** A name must not break the lines and columns. */
const clean = (text: string) =>
  text
    .replace(/[\s|]+/g, " ")
    .trim()
    .slice(0, 80);

export function buildContext(
  data: AppData,
  index: FoodIndex,
  mealName: (meal: MealSlot) => string,
  now: Date,
): ChatContext {
  const today = toDateKey(now);
  const entries = data.entries.filter((e) => e.date === today);
  const target = data.profile.targets ?? DEFAULT_TARGETS;
  const eaten = sumMacros(entries);

  const foods = new Map<string, Food>();
  const line = (food: Food, ...middle: string[]) => {
    const code = `F${foods.size + 1}`;
    foods.set(code, food);
    const name = clean(food.brand ? `${food.name} (${food.brand})` : food.name);
    return [code, name, food.state ?? "-", ...middle, macros(food)].join(" | ");
  };

  const stock = data.pantry
    .flatMap((item) => {
      const food = index.get(item.foodId);
      return food && item.gramsLeft > 0 ? [{ item, food, days: daysToExpiry(item, today) }] : [];
    })
    .sort((a, b) => (a.days ?? Infinity) - (b.days ?? Infinity))
    .slice(0, MAX_STOCK)
    .map(({ item, food, days }) =>
      line(food, isUnknownAmount(item) ? "?" : n(item.gramsLeft), days === null ? "-" : String(days)),
    );

  const inStock = new Set([...foods.values()].map((f) => f.id));
  const recent = [
    ...new Set([...data.entries].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).map((e) => e.foodId)),
  ]
    .flatMap((id) => {
      const food = id && !inStock.has(id) ? index.get(id) : undefined;
      return food ? [food] : [];
    })
    .slice(0, MAX_FOODS)
    .map((food) => line(food));

  const recipes = new Map<string, Recipe>();
  const dishes = data.recipes.slice(-MAX_RECIPES).flatMap((recipe) => {
    const facts = recipeFacts(recipe, index);
    if (facts.missing > 0 || facts.grams <= 0) return [];
    const code = `R${recipes.size + 1}`;
    recipes.set(code, recipe);
    return [[code, clean(recipe.name), n(facts.servingGrams), macros(facts.per100)].join(" | ")];
  });

  const meals = new Map<string, string>();
  const mealLines = data.meals.map((meal, i) => {
    const code = `M${i + 1}`;
    meals.set(code, meal.id);
    const what = entries
      .filter((e) => e.mealId === meal.id)
      .map((e) => `${clean(e.note ?? "?")}${e.grams ? ` ${n(e.grams)} g` : ""} ${n(e.kcal)} kcal`);
    return `${code} | ${clean(mealName(meal))} | ${what.join("; ") || "-"}`;
  });

  const weekday = now.toLocaleDateString("en-GB", { weekday: "long" });
  const time = now.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
  const section = (title: string, lines: string[]) => [title, ...(lines.length > 0 ? lines : ["(nothing)"])];
  const text = [
    `Now: ${weekday} ${today}, ${time}`,
    `Daily goal: ${words(target)}`,
    `Eaten today: ${words(eaten)}`,
    `Left today: ${words(deviation(target, eaten))}`,
    ...section("Meals (code | name | eaten today):", mealLines),
    ...section(
      "At home (code | food | state | g left, ? = unknown | days to the best-before date | kcal/protein/fat/carbs per 100 g):",
      stock,
    ),
    ...section("Recipes of the user (code | dish | g in one serving | kcal/protein/fat/carbs per 100 g):", dishes),
    ...section("Foods eaten lately, not at home now (code | food | state | kcal/protein/fat/carbs per 100 g):", recent),
  ].join("\n");
  return { text: text.slice(0, MAX_CONTEXT_CHARS), foods, recipes, meals };
}
