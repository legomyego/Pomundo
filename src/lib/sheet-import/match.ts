import { RUSSIAN_ENDING, toWords } from "@/lib/foods/search";
import { isDish } from "@/lib/foods/kinds";
import type { CatalogFood, Food, FoodState } from "@/lib/foods/types";

type Indexed = { food: Food; name: Set<string>; words: Set<string> };

const stem = (word: string) => {
  const short = word.replace(/(ом|ем)$/, "").replace(RUSSIAN_ENDING, "");
  return short.length >= 3 ? short : word;
};

/** "фарш 90/10" is minced meat with 10% of fat. */
const leanToFat = (text: string) =>
  text.replace(/(\d+)\s*\/\s*(\d+)/g, (whole, lean, fat) => (+lean + +fat === 100 ? `${fat}%` : whole));

/** Words without endings, so "молоко" and "молоком" are the same. */
export const stems = (text: string) => new Set(toWords(leanToFat(text)).map(stem));
const includesAll = (all: Set<string>, some: Set<string>) => [...some].every((w) => all.has(w));

/** The user's own foods come first. Dishes cooked at home are not products of the sheet. */
export function indexFoods(foods: Food[], catalog: CatalogFood[]): Indexed[] {
  const own = foods.filter((f) => !isDish(f));
  const corrected = new Set(own.flatMap((f) => (!f.barcode && f.sourceRef ? [f.sourceRef] : [])));
  const index = (food: Food, terms: string): Indexed => {
    const name = stems(food.name);
    return { food, name, words: new Set([...name, ...stems(`${food.brand ?? ""} ${terms}`)]) };
  };
  return [
    ...own.map((f) => index(f, "")),
    ...catalog.filter((f) => !corrected.has(f.sourceRef ?? "")).map((f) => index(f, f.terms ?? "")),
  ];
}

/**
 * exact = the same words as in the food's name, safe to use without asking.
 * guess = the food has all these words and some more, so the user has to confirm it.
 */
export function matchFood(
  name: string,
  state: FoodState | null,
  foods: Indexed[],
): { exact: Food | null; guess: Food | null } {
  const wanted = stems(name);
  // Weight without a note is taken as raw or dry: that is how food is usually weighed.
  const fits = (f: Food) => !f.state || (state ? f.state === state : f.state !== "cooked");
  const found = foods.filter((f) => includesAll(f.words, wanted));
  const best = (items: Indexed[]) => (items.find((i) => fits(i.food)) ?? (state ? undefined : items[0]))?.food ?? null;

  const exact = best(found.filter((f) => includesAll(wanted, f.name)));
  if (exact) return { exact, guess: null };
  // Words of the name mean more than synonyms, and a shorter name is closer.
  const byCloseness = [...found].sort(
    (a, b) =>
      Number(includesAll(b.name, wanted)) - Number(includesAll(a.name, wanted)) || a.name.size - b.name.size,
  );
  return { exact: null, guess: best(byCloseness) };
}
