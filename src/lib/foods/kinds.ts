import type { Food } from "./types";

// A dish cooked for several days lies in the stock like any other food. It is a food of the cook with the
// КБЖУ of what was cooked, and `sourceRef` tells which recipe it came from.

const DISH = "recipe:";

export const dishRef = (recipeId: string) => `${DISH}${recipeId}`;

/** The recipe of a dish cooked for several days, null = not a dish. */
export const dishRecipeId = (food: Partial<Pick<Food, "sourceRef">>): string | null =>
  food.sourceRef?.startsWith(DISH) ? food.sourceRef.slice(DISH.length) : null;

/** Cooked at home, not bought. One serving is its `pieceGrams`. */
export const isDish = (food: Partial<Pick<Food, "sourceRef">>): boolean => food.sourceRef?.startsWith(DISH) ?? false;

const DAIRY =
  /^(сыр(а|ы|ом|ок|ки)?|творо[гж].*|молок.*|кефир.*|йогурт.*|сметан.*|сливк.*|ряженк.*|рикотт.*|моцарелл.*|фет[аы]|пармезан.*|скир|cheese|cottage|milk|kefir|yogh?urt|skyr|quark|cream|ricotta|mozzarella|feta|parmesan|halloumi|sier(s|a|iņ.*)|biezpien.*|pien(s|a)|kefīr.*|jogurt.*|krējum.*)$/;
const WITH = new Set(["с", "со", "with", "ar"]);

/** Cheese, milk and the like, by any word of the name in Russian, English or Latvian. "Пицца с сыром" is not. */
export function isDairy({ name }: Pick<Food, "name">): boolean {
  const words = name.toLowerCase().split(/[^\p{L}]+/u);
  return words.some((w, i) => DAIRY.test(w) && !WITH.has(words[i - 1]));
}

const FRUIT =
  /^(банан|яблок|груш|апельсин|мандарин|грейпфрут|виноград|персик|нектарин|абрикос|слив[аы]($| )|манго|ананас|киви|хурм|арбуз|дын|черешн|вишн|клубник|малин|черник|голубик|ежевик|смородин|финик|изюм|курага|чернослив|инжир|гранат($| )|фрукт|ягод|banan|apple|pear($|s| )|orange|mandarin|grape|peach|mango|pineapple|kiwi|melon|watermelon|cherr|strawberr|raspberr|blueberr|berries|raisin|fruit|ābol|bumbier|apelsīn|vīnog|persik|ananas|arbūz|melone|ķirš|zemen|aven|mellen|rozīn|augļ)/i;

/** Sweet fruit has the numbers of a side, but nobody eats mince with a banana. */
export const isFruit = ({ name }: Pick<Food, "name">): boolean => FRUIT.test(name);

/** Nobody buys water, and it has no price. */
export const isWater = (food: Pick<Food, "name">): boolean => /^вода(?![а-яё])/i.test(food.name);

/** The same product, one of them corrected by the user: a correction keeps `sourceRef` but gets its own id. */
export const isCorrectionOf = (a: Food | undefined, b: Pick<Food, "sourceRef" | "state">): boolean =>
  !!a?.sourceRef && a.sourceRef === b.sourceRef && (a.state ?? null) === (b.state ?? null);
