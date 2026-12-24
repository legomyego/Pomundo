import { FOOD_STATES, type FoodState } from "@/lib/foods/types";
import type { StateWords } from "@/lib/foods/search";

/** g = weighed (ml count as grams), the others need the weight of one. */
export type Unit = "g" | "piece" | "tablespoon" | "teaspoon";

export type Ingredient = {
  name: string;
  /** What the text says. null = not said. */
  state: FoodState | null;
  /** null = the text has no amount, as in "ужин в гостях". */
  amount: { value: number; unit: Unit } | null;
};

const NUMBER = String.raw`(\d+(?:[.,]\d+)?)`;
const END = String.raw`(?![\p{L}\p{N}])`;
const WEIGHT = new RegExp(String.raw`[~≈]?\s*${NUMBER}\s*(кг|килограмм\p{L}*|г|гр|грамм\p{L}*|мл|л|литр\p{L}*)\.?${END}`, "iu");
const PIECES = new RegExp(String.raw`${NUMBER}\s*(?:шт|штук\p{L}*|шарик\p{L}*)\.?${END}`, "iu");
const SPOON = new RegExp(
  String.raw`(?:${NUMBER}\s*)?(ст\.?\s*л|ч\.?\s*л|(?:столов\p{L}+\s+|чайн\p{L}+\s+)?лож(?:к\p{L}+|ек))\.?${END}`,
  "iu",
);
const LEADING_COUNT = new RegExp(String.raw`^${NUMBER}\s+(?=\p{L})`, "u");

const toNumber = (s: string) => Number(s.replace(",", "."));
const plain = (s: string) => s.toLowerCase().replaceAll("ё", "е");

/** Cuts at commas and the like, but not inside brackets and not in "1,5". */
function splitParts(text: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let part = "";
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === "(") depth++;
    if (c === ")") depth = Math.max(0, depth - 1);
    const isDecimal = c === "," && /\d/.test(text[i - 1] ?? "") && /\d/.test(text[i + 1] ?? "");
    if (depth === 0 && /[,;+\n]/.test(c) && !isDecimal) {
      parts.push(part);
      part = "";
    } else part += c;
  }
  return [...parts, part];
}

/** "творог 200 г с ягодами 50 г" is two foods. */
function splitByWeights(part: string): string[] {
  const parts: string[] = [];
  let rest = part;
  for (;;) {
    const m = WEIGHT.exec(rest);
    if (!m) break;
    const end = m.index + m[0].length;
    if (!WEIGHT.test(rest.slice(end))) break;
    parts.push(rest.slice(0, end));
    rest = rest.slice(end).replace(/^\s*(с|со|и)\s+/iu, "");
  }
  return [...parts, rest];
}

function parseIngredient(text: string, stateOf: (word: string) => FoodState | null): Ingredient | null {
  let state: FoodState | null = null;
  // "ужин: гречка 80 г": what stands before the colon says when, not what.
  let rest = text.replace(/^[^:\d]*:\s*/, "");

  rest = rest.replace(/\(([^)]*)\)/g, (whole, inside: string) => {
    const found = stateOf(inside.trim());
    if (found) state = found;
    return found || /оценк/i.test(inside) ? " " : whole;
  });

  let amount: Ingredient["amount"] = null;
  const take = (pattern: RegExp, read: (m: RegExpExecArray) => Ingredient["amount"]) => {
    const m = pattern.exec(rest);
    if (!m) return;
    amount ??= read(m);
    rest = `${rest.slice(0, m.index)} ${rest.slice(m.index + m[0].length)}`;
  };
  take(WEIGHT, (m) => ({
    value: toNumber(m[1]) * (/^(кг|кило|л)/i.test(m[2]) ? 1000 : 1),
    unit: "g",
  }));
  take(PIECES, (m) => ({ value: toNumber(m[1]), unit: "piece" }));
  take(SPOON, (m) => ({ value: m[1] ? toNumber(m[1]) : 1, unit: /^ч/i.test(m[2]) ? "teaspoon" : "tablespoon" }));
  rest = rest.trim();
  take(LEADING_COUNT, (m) => ({ value: toNumber(m[1]), unit: "piece" }));

  const words = rest.split(/\s+/).filter((word) => {
    const found = stateOf(word);
    if (found) state ??= found;
    return !found && /[\p{L}\p{N}]/u.test(word);
  });
  const name = words.join(" ");
  if (!/\p{L}/u.test(name)) return null;
  if (amount !== null && (amount as { value: number }).value <= 0) amount = null;
  return { name, state, amount };
}

/** "гречка 80 г (сухая), 2 яйца" as a list of foods. */
export function parseComposition(text: string, stateWords: StateWords): Ingredient[] {
  const states = new Map(
    FOOD_STATES.flatMap((s) => plain(stateWords[s]).split(/\s+/).map((word): [string, FoodState] => [word, s])),
  );
  const stateOf = (word: string) => states.get(plain(word)) ?? null;
  return splitParts(text)
    .flatMap(splitByWeights)
    .flatMap((part) => parseIngredient(part, stateOf) ?? []);
}
