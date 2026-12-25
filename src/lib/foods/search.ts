import type { DiaryEntry } from "@/lib/diary/types";
import { memoLast } from "@/lib/memo";
import type { Recipe } from "@/lib/recipes/types";
import { isDish } from "./kinds";
import type { CatalogFood, Food, FoodState } from "./types";

const LIMIT = 30;
const STATE_ORDER: Record<FoodState, number> = { raw: 0, dry: 1, cooked: 2 };
export const RUSSIAN_ENDING = /(ого|его|ами|ая|ое|ые|ие|ий|ый|ой|ую|ов|[аеиоуыэюяйь])$/;

/** Words that mean a state in a query, such as "сухие" in "макароны сухие". */
export type StateWords = Record<FoodState, string>;

type Item = { food: Food; own: boolean; lastUsed: string; terms: string };

export function toWords(text: string): string[] {
  return text
    .toLowerCase()
    .replaceAll("ё", "е")
    .replaceAll(",", ".")
    .split(/[^\p{L}\p{N}.%]+/u)
    .map((w) => w.replace(/^\.+|\.+$/g, ""))
    .filter(Boolean);
}

/** "яйца" finds "яйцо": the ending is dropped, and the word may be longer only by an ending. */
function matchesStem(word: string, token: string): boolean {
  const stem = token.replace(RUSSIAN_ENDING, "");
  return stem !== token && stem.length >= 3 && word.startsWith(stem) && word.length <= stem.length + 2;
}

/** 0 is the best. null = the food does not match. */
function scoreToken(token: string, name: string[], other: string[]): number | null {
  const [first = ""] = name;
  if (first === token || matchesStem(first, token)) return 0;
  if (name.includes(token) || first.startsWith(token)) return 1;
  if (name.some((w) => w.startsWith(token))) return 2;
  if (name.some((w) => matchesStem(w, token))) return 3;
  if (other.some((w) => w.startsWith(token) || matchesStem(w, token))) return 5;
  return null;
}

/**
 * Own foods and the shared ones. A shared food that the user corrected is replaced by the user's copy.
 * Cooked dishes are left out: they are found by searchByName() while there is something left of them.
 */
function collect(foods: Food[], catalog: CatalogFood[], entries: DiaryEntry[]): Item[] {
  const own = foods.filter((f) => !isDish(f));
  const lastUsed = new Map<string, string>();
  for (const e of entries) {
    if (e.foodId && e.createdAt > (lastUsed.get(e.foodId) ?? "")) lastUsed.set(e.foodId, e.createdAt);
  }
  const corrected = new Set(own.flatMap((f) => (!f.barcode && f.sourceRef ? [f.sourceRef] : [])));
  const terms = new Map(catalog.map((f) => [f.sourceRef, f.terms ?? ""]));
  return [
    ...own.map((food) => ({
      food,
      own: true,
      lastUsed: lastUsed.get(food.id) ?? "",
      terms: food.barcode ? "" : (terms.get(food.sourceRef) ?? ""),
    })),
    ...catalog
      .filter((f) => !isDish(f) && (f.barcode || !corrected.has(f.sourceRef ?? "")))
      .map((food) => ({ food, own: false, lastUsed: lastUsed.get(food.id) ?? "", terms: food.terms ?? "" })),
  ];
}

/** The same for every letter that is typed. */
const itemsOf = memoLast(collect);
const variantsOf = memoLast(collect);
const NO_ENTRIES: DiaryEntry[] = [];

type Words = { name: string[]; other: string[] };

/** Cutting names into words is the slow part of a search, so it is done once for each list of foods. */
const wordsOf = memoLast((items: Item[], states: StateWords): Words[] =>
  items.map(({ food, terms }) => ({
    name: toWords(food.name),
    other: toWords(`${food.brand ?? ""} ${terms} ${food.state ? states[food.state] : ""}`),
  })),
);

/** Without a query: recently eaten foods, then the user's other foods. */
export function searchFoods(
  query: string,
  data: { foods: Food[]; entries: DiaryEntry[] },
  catalog: CatalogFood[],
  stateWords: StateWords,
): Food[] {
  const items = itemsOf(data.foods, catalog, data.entries);
  const tokens = toWords(query);

  if (tokens.length === 0) {
    return items
      .filter((i) => i.lastUsed || i.own)
      .sort((a, b) => b.lastUsed.localeCompare(a.lastUsed) || b.food.createdAt.localeCompare(a.food.createdAt))
      .slice(0, LIMIT)
      .map((i) => i.food);
  }

  const words = wordsOf(items, stateWords);
  return items
    .flatMap((item, i) => {
      const { food } = item;
      const { name, other } = words[i];
      let score = (item.own ? -3 : 0) + (item.lastUsed ? -3 : 0);
      for (const token of tokens) {
        const s = scoreToken(token, name, other);
        if (s === null) return [];
        score += s;
      }
      return [{ food, score }];
    })
    .sort(
      (a, b) =>
        a.score - b.score ||
        a.food.name.length - b.food.name.length ||
        a.food.name.localeCompare(b.food.name) ||
        (a.food.state ? STATE_ORDER[a.food.state] : 0) - (b.food.state ? STATE_ORDER[b.food.state] : 0),
    )
    .slice(0, LIMIT)
    .map((r) => r.food);
}

/**
 * Foods whose КБЖУ may suit a product with this name. "Виноград белый Италия" is not in the base as a whole,
 * so then a food named by any one of the words will do.
 */
export function searchSimilar(
  name: string,
  data: { foods: Food[]; entries: DiaryEntry[] },
  catalog: CatalogFood[],
  stateWords: StateWords,
): Food[] {
  const tokens = toWords(name);
  if (tokens.length === 0) return [];
  const exact = searchFoods(name, data, catalog, stateWords);
  if (exact.length > 0 || tokens.length === 1) return exact;
  const found = tokens
    .filter((token) => token.length >= 3)
    .flatMap((token) =>
      searchFoods(token, data, catalog, stateWords).filter(
        (f) => scoreToken(token, toWords(f.name).slice(0, 1), []) !== null,
      ),
    );
  return [...new Map(found.map((f) => [f.id, f])).values()];
}

/** Without a query: the latest eaten or created ones. */
export function searchRecipes(query: string, recipes: Recipe[], entries: DiaryEntry[]): Recipe[] {
  const tokens = toWords(query);
  if (tokens.length === 0) {
    const lastUsed = new Map<string, string>();
    for (const e of entries) {
      if (e.recipeId && e.createdAt > (lastUsed.get(e.recipeId) ?? "")) lastUsed.set(e.recipeId, e.createdAt);
    }
    const time = (r: Recipe) => lastUsed.get(r.id) ?? r.createdAt;
    return [...recipes].sort((a, b) => time(b).localeCompare(time(a))).slice(0, 5);
  }
  return searchByName(query, recipes);
}

/** Dishes by the words of their names, the best match first. Without a query: all of them. */
export function searchByName<T extends { name: string }>(query: string, dishes: T[]): T[] {
  const tokens = toWords(query);
  return dishes
    .flatMap((dish) => {
      const name = toWords(dish.name);
      const scores = tokens.map((token) => scoreToken(token, name, []));
      if (scores.some((s) => s === null)) return [];
      return [{ dish, score: scores.reduce<number>((sum, s) => sum + (s ?? 0), 0) }];
    })
    .sort((a, b) => a.score - b.score || a.dish.name.localeCompare(b.dish.name))
    .slice(0, LIMIT)
    .map((r) => r.dish);
}

/** The same food weighed raw, dry or cooked, this one included. */
export function findStateVariants(food: Food, foods: Food[], catalog: CatalogFood[]): Food[] {
  if (!food.state) return [food];
  const variants = new Map<FoodState, Food>([[food.state, food]]);
  for (const { food: f } of variantsOf(foods, catalog, NO_ENTRIES)) {
    if (f.state && !variants.has(f.state) && f.name === food.name && f.brand === food.brand) variants.set(f.state, f);
  }
  return [...variants.values()].sort((a, b) => STATE_ORDER[a.state!] - STATE_ORDER[b.state!]);
}
