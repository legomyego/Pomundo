import { toWords } from "@/lib/foods/search";
import type { CatalogFood, Food } from "@/lib/foods/types";
import { round2 } from "@/lib/numbers";
import { indexFoods, matchFood } from "@/lib/sheet-import/match";

// "Мука — 2 ст. л." as a name and grams. Spoons, cups and pieces are turned into grams by usual weights, so
// they are only a suggestion that the user sees and corrects.

export type IngredientLine = {
  /** As on the page. */
  text: string;
  name: string;
  /** null = the line does not say how much. */
  grams: number | null;
  /** Counted from spoons, cups or pieces and not weighed. */
  approximate: boolean;
};

type Unit = { pattern: string; grams?: number; ml?: number; piece?: number; exact?: boolean };

/** Longer words first. \p{L}* takes the endings. */
const UNITS: Unit[] = [
  { pattern: String.raw`килограмм\p{L}*|кг|kilogram\p{L}*|kg`, grams: 1000, exact: true },
  { pattern: String.raw`миллилитр\p{L}*|мл|millilit\p{L}*|mililitr\p{L}*|ml`, ml: 1, exact: true },
  { pattern: String.raw`грамм\p{L}*|гр|г|grams?|grami?|gr|g`, grams: 1, exact: true },
  { pattern: String.raw`литр\p{L}*|л|lit(?:er|re)s?|litr\p{L}*|l`, ml: 1000, exact: true },
  { pattern: String.raw`дес(?:ертн\p{L}*)?\.?\s*л(?:ож\p{L}*)?`, ml: 10 },
  { pattern: String.raw`ст(?:олов\p{L}*)?\.?\s*л(?:ож\p{L}*)?|tablespoons?|tbsps?|tbs|ēd(?:amkarot\p{L}*|\.?\s*k(?:ar\p{L}*)?)`, ml: 15 },
  { pattern: String.raw`ч(?:айн\p{L}*)?\.?\s*л(?:ож\p{L}*)?|teaspoons?|tsps?|tēj(?:karot\p{L}*|\.?\s*k(?:ar\p{L}*)?)`, ml: 5 },
  { pattern: String.raw`стакан\p{L}*|ст|cups?|glāz\p{L}*`, ml: 240 },
  { pattern: String.raw`ounces?|oz`, grams: 28.35 },
  { pattern: String.raw`pounds?|lbs?`, grams: 453.6 },
  { pattern: String.raw`щепот\p{L}*|pinch(?:es)?|šķipsn\p{L}*`, grams: 0.5 },
  { pattern: String.raw`зубч\p{L}*|зубок|зуб|cloves?|daiviņ\p{L}*`, grams: 4 },
  { pattern: String.raw`пуч\p{L}*|bunch(?:es)?|saišķ\p{L}*`, grams: 40 },
  { pattern: String.raw`штук\p{L}*|шт|pieces?|pcs?|gab(?:al\p{L}*)?`, piece: 1 },
]; // prettier-ignore

/** Grams in a millilitre of what is measured by volume. Water and everything else is 1. */
const DENSITY: [RegExp, number][] = [
  [/какао|cocoa|kakao/i, 0.45],
  [/овсян|геркулес|oat|auzu/i, 0.4],
  [/мук|крахмал|flour|starch|milt|ciete/i, 0.55],
  [/сахарн\p{L}* пудр|powdered sugar|icing sugar|pūdercukur/iu, 0.5],
  [/сахар|sugar|cukur/i, 0.85],
  [/рис|греч|пшен|булгур|rice|buckwheat|rīs|griķ/i, 0.8],
  [/масл\p{L}*|\boil\b|eļļ/iu, 0.92],
  [/сыр|cheese|sier/i, 0.45],
  [/орех|миндал|\bnuts?\b|almond|walnut|riekst/i, 0.5],
  [/м[её]д(?!\p{L})|honey|medus/iu, 1.4],
  [/соль|соли|\bsalt\b|\bsāls\b/i, 1.2],
];

/** Usual weight of one, without the shell or peel. */
const PIECE: [RegExp, number][] = [
  [/перепелин/i, 10],
  [/желт(?:ок|к)|yolk|dzeltenum/i, 18],
  [/белок|белк|egg white|olbaltum/i, 35],
  [/яйц|яиц|\beggs?\b|\bola|\boliņ/i, 55],
  [/чеснок|garlic|ķiplok/i, 4],
  [/лук|onion|sīpol/i, 100],
  [/морков|carrot|burkān/i, 80],
  [/картоф|картош|potato|kartupe/i, 120],
  [/помидор|томат|tomato|tomāt/i, 110],
  [/огур|cucumber|gurķ/i, 120],
  [/перец|перц|bell pepper|paprik/i, 150],
  [/кабач|цук+ини|zucchini|courgette|cukīn/i, 250],
  [/баклаж|eggplant|aubergine|baklaž/i, 250],
  [/яблок|apple|ābol/i, 150],
  [/банан|banana|banān/i, 120],
  [/лимон|lemon|citron/i, 80],
  [/авокадо|avocado/i, 150],
  [/св[её]кл|beet|biet/i, 150],
  [/груд|breast|krūtiņ/i, 170],
];

const FRACTIONS: Record<string, string> = { "½": "1/2", "⅓": "1/3", "⅔": "2/3", "¼": "1/4", "¾": "3/4", "⅛": "1/8" };
const ONE = String.raw`(?:\d+\s+\d+\/\d+|\d+\/\d+|\d+(?:[.,]\d+)?)`;
const AMOUNT = String.raw`(${ONE})(?:\s*(?:-|–|—|до|to|līdz)\s*(${ONE}))?`;
const END = String.raw`(?![\p{L}\p{N}])`;
const MEASURES = UNITS.map((unit) => ({
  unit,
  pattern: new RegExp(String.raw`(?<![\p{L}\p{N}.,/])${AMOUNT}\s*(?:${unit.pattern})\.?${END}`, "iu"),
}));
const COUNT = new RegExp(String.raw`(?<![\p{L}\p{N}.,/])${AMOUNT}(?![\p{L}\p{N}%.,/])`, "u");
/** "щепотка соли": one of it. */
const SINGLE = UNITS.filter((u) => !u.exact && u.piece === undefined && u.ml !== 240).map((unit) => ({
  unit,
  pattern: new RegExp(String.raw`(?<!\p{L})(?:${unit.pattern})\.?${END}`, "iu"),
}));

function toNumber(text: string): number {
  return text.split(/\s+/).reduce((sum, part) => {
    const [a, b] = part.replace(",", ".").split("/").map(Number);
    return sum + (b ? a / b : a);
  }, 0);
}

/** "2-3" is taken as the middle. */
const readAmount = (m: RegExpExecArray) => (m[2] ? (toNumber(m[1]) + toNumber(m[2])) / 2 : toNumber(m[1]));
const usual = (table: [RegExp, number][], name: string) => table.find(([pattern]) => pattern.test(name))?.[1] ?? null;

const NOISE =
  /(?<!\p{L})(по вкусу|по желанию|банк\p{L}*|упаковк\p{L}*|пачк\p{L}*|cans?|packages?|kārb\p{L}*|pac(?:iņ|k)\p{L}*|для \p{L}+|свеж\p{L}+|крупн\p{L}+|средн\p{L}+|небольш\p{L}+|маленьк\p{L}+|молот\p{L}+|нарезанн\p{L}+|to taste|chopped|fresh|freshly|large|medium|small|of|pēc garšas|svaig\p{L}+|liel\p{L}+|maz\p{L}+)(?!\p{L})/giu;

function toName(rest: string): string {
  const [first] = rest
    .replace(/\([^)]*\)/g, " ")
    .replace(NOISE, " ")
    .replace(/^[\s\-–—:•*·,.]+(\d+\s+)?|^\d+\s+(?=\p{L})/u, "")
    .split(/\s[-–—]\s|[:;]|,(?!\d)/);
  return first.replace(/^[\s\-–—•*·.]+|[\s\-–—•*·.]+$/g, "").replace(/\s+/g, " ");
}

/** null = there is no food in the line, such as "Для соуса:". */
export function parseIngredientLine(line: string): IngredientLine | null {
  const text = line.replace(/\s+/g, " ").trim();
  if (!/\p{L}/u.test(text) || /:$/.test(text)) return null;
  const plain = text.replace(/\s*[½⅓⅔¼¾⅛]/g, (c) => ` ${FRACTIONS[c.trim()]}`);

  // The weight wins over the spoons when the line has both: "2 ст. л. (30 г)".
  let found: { m: RegExpExecArray; unit: Unit; count: number } | null = null;
  for (const { unit, pattern } of MEASURES) {
    const m = pattern.exec(plain);
    if (m) {
      found = { m, unit, count: readAmount(m) };
      break;
    }
  }
  if (!found) {
    const m = COUNT.exec(plain);
    if (m) found = { m, unit: { pattern: "", piece: 1 }, count: readAmount(m) };
  }
  if (!found) {
    for (const { unit, pattern } of SINGLE) {
      const m = pattern.exec(plain);
      if (m) {
        found = { m, unit, count: 1 };
        break;
      }
    }
  }

  let rest = found ? `${plain.slice(0, found.m.index)} ${plain.slice(found.m.index + found.m[0].length)}` : plain;
  for (const { pattern } of MEASURES) rest = rest.replace(pattern, " ");
  const name = toName(rest) || toName(rest.replace(/[,;:]/g, " "));
  if (!/\p{L}/u.test(name)) return null;
  if (!found || !(found.count > 0)) return { text, name, grams: null, approximate: false };

  const { unit, count } = found;
  const one = unit.grams ?? (unit.ml !== undefined ? unit.ml * (usual(DENSITY, rest) ?? 1) : usual(PIECE, rest));
  const grams = one === null ? null : count * one;
  return {
    text,
    name,
    grams: grams === null ? null : grams < 10 ? round2(grams) : Math.round(grams),
    approximate: grams !== null && !unit.exact,
  };
}

/** Water and seasonings hardly have calories, and there is nothing in the base to link them to. */
const PLAIN =
  /^(?:вод[аы]|кипят\p{L}*|сол[ьи]|сод[аы]|(?:чёрн|черн|бел|душист)\p{L}*\s+пер\p{L}*|пер(?:ец|ца)\s+(?:чёрн|черн|бел|душист|горош|молот)\p{L}*|пер(?:ец|ца)(?=\s*(?:$|[,(]|по |и ))|специ\p{L}*|приправ\p{L}*|лавр\p{L}*|ванил\p{L}*|разрыхлит\p{L}*|дрожж\p{L}*|уксус\p{L}*|(?:hot |cold |warm )?water|salt|(?:black |ground )*pepper|baking (?:soda|powder)|ūden\p{L}*|sāls|(?:melnie |maltie )*pipari)(?!\p{L})/iu;

export const isSeasoning = (line: IngredientLine) => PLAIN.test(line.name);

export type FoundFood = { food: Food; sure: boolean };

/** Pages say more than the names in the base do: "филе куриное охлаждённое". Words are dropped from the end, then from the start. */
export function createMatcher(own: Food[], catalog: CatalogFood[]): (name: string) => FoundFood | null {
  const foods = indexFoods(own, catalog);
  return (name) => {
    const words = toWords(name);
    const whole = matchFood(name, null, foods);
    if (whole.exact) return { food: whole.exact, sure: true };
    if (whole.guess) return { food: whole.guess, sure: false };
    for (let size = words.length - 1; size > 0; size--) {
      for (const part of [words.slice(0, size), words.slice(-size)]) {
        const text = part.join(" ");
        if (text.length < 3 || !/\p{L}{3}/u.test(text)) continue;
        const { exact, guess } = matchFood(text, null, foods);
        const food = exact ?? guess;
        if (food) return { food, sure: false };
      }
    }
    return null;
  };
}
