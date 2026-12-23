import { round2 } from "@/lib/numbers";
import type { BarcodeLookup, FoodDraft } from "./types";

// 3.4 is pinned on purpose: from 3.5 the nutrition structure is different and still changing.
// The server converts products to the structure of the requested version.
const API = "https://world.openfoodfacts.org/api/v3.4/product";
// "quantity" is not used here, but without it the API leaves out product_quantity when nutriments are requested.
const FIELDS = "product_name,product_name_ru,brands,quantity,product_quantity,product_quantity_unit,nutriments";
const USER_AGENT = "Pomona/0.1";
const KJ_PER_KCAL = 4.184;

export class OpenFoodFactsError extends Error {
  constructor(readonly reason: "busy" | "unavailable") {
    super(`Open Food Facts: ${reason}`);
  }
}

type Json = Record<string, unknown>;

function asObject(value: unknown): Json {
  return typeof value === "object" && value !== null ? (value as Json) : {};
}

function text(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

/** The API returns numbers both as numbers and as strings. */
function amount(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 ? round2(n) : null;
}

export function toFoodDraft(code: string, product: Json): FoodDraft {
  const nutriments = asObject(product.nutriments);
  const per100 = (key: string) => amount(nutriments[`${key}_100g`]);
  const kj = per100("energy-kj") ?? per100("energy"); // "energy" is always in kJ
  const unit = text(product.product_quantity_unit) ?? "g";

  return {
    name: text(product.product_name_ru) ?? text(product.product_name),
    brand: text(product.brands)?.split(",")[0].trim() || null,
    barcode: code,
    kcal: per100("energy-kcal") ?? (kj === null ? null : round2(kj / KJ_PER_KCAL)),
    protein: per100("proteins"),
    fat: per100("fat"),
    carbs: per100("carbohydrates"),
    fiber: per100("fiber"),
    sugar: per100("sugars"),
    salt: per100("salt"),
    packageGrams: unit === "g" || unit === "ml" ? amount(product.product_quantity) || null : null,
    source: "off",
    sourceRef: code,
  };
}

export async function lookupOpenFoodFacts(code: string): Promise<BarcodeLookup> {
  let status: number;
  let body: Json;
  try {
    const res = await fetch(`${API}/${code}?fields=${FIELDS}`, {
      headers: { "User-Agent": USER_AGENT, Accept: "application/json" },
      signal: AbortSignal.timeout(10_000),
      cache: "no-store",
    });
    status = res.status;
    if (status === 429 || status === 503) throw new OpenFoodFactsError("busy");
    body = asObject(await res.json());
  } catch (e) {
    if (e instanceof OpenFoodFactsError) throw e;
    throw new OpenFoodFactsError("unavailable");
  }

  // Also covers product_found_with_a_different_product_type (cosmetics and so on).
  if (status === 404 && asObject(body.result).id) return { status: "not_found" };
  if (status !== 200 || !body.product) throw new OpenFoodFactsError("unavailable");
  return { status: "found", food: toFoodDraft(code, asObject(body.product)) };
}
