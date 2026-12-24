import type { CatalogFood } from "@/lib/foods/types";
import type { FoodIndex } from "@/lib/foods/all-foods";
import { searchFoods, type StateWords } from "@/lib/foods/search";
import { round2 } from "@/lib/numbers";
import type { Macros } from "@/lib/nutrition";
import { recipeFacts } from "@/lib/recipes/calc";
import type { AppData } from "@/lib/store/data";
import type { ChatContext } from "./context";

/** A food the AI proposes to add. Nothing is written until the user presses the button. */
export type ProposedItem = {
  name: string;
  grams: number;
  foodId?: string;
  recipeId?: string;
  /** Per 100 g. Of the food or the dish when there is one, otherwise estimated by the AI. */
  per100: Macros;
};

export type Proposal = { items: ProposedItem[]; mealId: string | null };

const MAX_ITEMS = 15;
const MAX_GRAMS = 5_000;
const BLOCK = /```\s*(?:add|json)?\s*(\[[\s\S]*?\])\s*```/;

type RawItem = Record<string, unknown>;

/** Separates the text for the user from the block with the foods. */
export function splitAnswer(answer: string): { text: string; raw: RawItem[] } {
  const match = BLOCK.exec(answer);
  let raw: RawItem[] = [];
  try {
    const parsed: unknown = JSON.parse(match?.[1] ?? "[]");
    if (Array.isArray(parsed)) raw = parsed.filter((i): i is RawItem => typeof i === "object" && i !== null);
  } catch {
    // A broken block: the text is still useful.
  }
  const text = answer
    .replace(BLOCK, "")
    .replace(/```add[\s\S]*$/, "") // cut off in the middle
    .replace(/\*\*(.+?)\*\*/g, "$1")
    .replace(/^#+\s+/gm, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  return { text, raw: raw.slice(0, MAX_ITEMS) };
}

const number = (value: unknown, max: number) =>
  typeof value === "number" && value >= 0 && value <= max ? round2(value) : null;

/** The numbers of the AI. They are not checked yet. */
function readMacros({ per100g }: RawItem): Macros | null {
  const raw = (typeof per100g === "object" && per100g !== null ? per100g : {}) as RawItem;
  const [kcal, protein, fat, carbs] = ["kcal", "protein", "fat", "carbs"].map((key) => number(raw[key], 10_000));
  return kcal !== null && protein !== null && fat !== null && carbs !== null ? { kcal, protein, fat, carbs } : null;
}

const isPossible = (m: Macros) => m.kcal <= 900 && m.protein + m.fat + m.carbs <= 101;

const scaled = (m: Macros, factor: number): Macros => ({
  kcal: round2(m.kcal * factor),
  protein: round2(m.protein * factor),
  fat: round2(m.fat * factor),
  carbs: round2(m.carbs * factor),
});

/** Whether the numbers of the AI and of a known food can be of the same thing. */
const isClose = (a: Macros, b: Macros) =>
  Math.abs(a.kcal - b.kcal) <= Math.max(25, 0.25 * b.kcal) &&
  (["protein", "fat", "carbs"] as const).every((key) => Math.abs(a[key] - b[key]) <= 7);

const macrosOf = ({ kcal, protein, fat, carbs }: Macros): Macros => ({ kcal, protein, fat, carbs });

/**
 * Finds the proposed foods in the user's data and in the shared base, so that the diary gets their numbers.
 * The numbers of the AI are used only for what is not found.
 */
export function resolveProposal(
  raw: RawItem[],
  context: ChatContext,
  data: AppData,
  foods: FoodIndex,
  catalog: CatalogFood[],
  stateWords: StateWords,
): Proposal | null {
  const rows = raw.flatMap((r) => {
    const name = typeof r.name === "string" ? r.name.trim().slice(0, 120) : "";
    const grams = number(r.grams, MAX_GRAMS);
    if (!name || !grams) return [];
    const ref = typeof r.ref === "string" ? r.ref : "";
    const food = context.foods.get(ref);
    const recipe = context.recipes.get(ref);
    const known = recipe ? recipeFacts(recipe, foods).per100 : food;
    return [{ name, grams, food, recipe, known, guess: readMacros(r) }];
  });
  // Sometimes the AI writes the numbers of the whole amount. It shows in the foods whose numbers are known.
  const isWhole = rows.some(
    ({ known, guess, grams }) =>
      known && guess && !isClose(guess, known) && isClose(scaled(guess, 100 / grams), known),
  );

  const items = rows.flatMap(({ name, grams, food, recipe, known, guess: written }): ProposedItem[] => {
    const guess = written && (isWhole ? scaled(written, 100 / grams) : written);
    // The AI copies the numbers together with the code, so different numbers mean a wrong code.
    if (known && (!guess || isClose(guess, known))) {
      const per100 = macrosOf(known);
      return recipe
        ? [{ name: recipe.name, grams, recipeId: recipe.id, per100 }]
        : [{ name: food!.name, grams, foodId: food!.id, per100 }];
    }
    if (!guess) return [];
    const found = searchFoods(name, data, catalog, stateWords).find((f) => isClose(guess, f));
    if (found) return [{ name: found.name, grams, foodId: found.id, per100: macrosOf(found) }];
    return isPossible(guess) ? [{ name, grams, per100: guess }] : [];
  });
  if (items.length === 0) return null;
  const meal = raw.map((r) => (typeof r.meal === "string" ? context.meals.get(r.meal) : undefined)).find(Boolean);
  return { items, mealId: meal ?? null };
}

/** The block as the AI wrote it, with the codes of today's context: it is sent back as a part of the talk. */
export function toBlock({ items, mealId }: Proposal, context: ChatContext): string {
  const code = <T>(map: ReadonlyMap<string, T>, test: (value: T) => boolean) =>
    [...map].find(([, value]) => test(value))?.[0] ?? null;
  const rows = items.map(({ name, grams, foodId, recipeId, per100 }) => ({
    name,
    grams,
    meal: code(context.meals, (id) => id === mealId),
    ref: recipeId ? code(context.recipes, (r) => r.id === recipeId) : code(context.foods, (f) => f.id === foodId),
    per100g: per100,
  }));
  return `\n\`\`\`add\n${JSON.stringify(rows)}\n\`\`\``;
}
