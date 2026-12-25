import "server-only";
import { round2 } from "@/lib/numbers";
import type { FoundFood } from "./found";

// Foods without a label, from the food database of the US Department of Agriculture (public domain, CC0).
// Branded foods are left out: they are American packages.
const API = "https://api.nal.usda.gov/fdc/v1/foods/search";
const DATA_TYPES = ["Foundation", "SR Legacy", "Survey (FNDDS)"];
const PAGE_SIZE = 25;
const SALT_IN_SODIUM = 2.5;

type UsdaFood = {
  fdcId: number;
  description: string;
  foodNutrients?: { nutrientId: number; value?: number }[];
};

/** null = one of the КБЖУ is missing. */
function toFoundFood({ fdcId, description, foodNutrients = [] }: UsdaFood): FoundFood | null {
  const values = new Map(foodNutrients.map((n) => [n.nutrientId, n.value]));
  const first = (...ids: number[]) => ids.map((id) => values.get(id)).find((v) => v !== undefined) ?? null;
  // Newer entries have calories only by the Atwater factors, and total fat under another number.
  const kcal = first(1008, 2048, 2047);
  const protein = first(1003);
  const fat = first(1004, 1085);
  const carbs = first(1005);
  if (kcal === null || protein === null || fat === null || carbs === null) return null;
  const fiber = first(1079);
  const sugar = first(2000, 1063);
  const sodium = first(1093); // mg
  return {
    id: String(fdcId),
    name: description,
    original: description,
    kcal: round2(kcal),
    protein: round2(protein),
    fat: round2(fat),
    // Without fibre, as on European labels and in the shared base.
    carbs: round2(Math.max(0, carbs - (fiber ?? 0))),
    fiber: fiber === null ? null : round2(fiber),
    sugar: sugar === null ? null : round2(sugar),
    salt: sodium === null ? null : round2((sodium * SALT_IN_SODIUM) / 1000),
  };
}

/** Understands English only. Values are per 100 g. Throws when there is no answer. */
export async function searchUsda(query: string): Promise<FoundFood[]> {
  // The demo key allows a few requests a day and is shared with others: enough to try, not to use.
  const key = process.env.FDC_API_KEY || "DEMO_KEY";
  const response = await fetch(API, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Api-Key": key },
    body: JSON.stringify({ query, dataType: DATA_TYPES, pageSize: PAGE_SIZE }),
    signal: AbortSignal.timeout(10_000),
    cache: "no-store",
  });
  if (!response.ok) throw new Error(`USDA answered ${response.status}: ${(await response.text()).slice(0, 200)}`);
  const { foods = [] } = (await response.json()) as { foods?: UsdaFood[] };
  return foods.flatMap((food) => toFoundFood(food) ?? []);
}
