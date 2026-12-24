import type { LabelFacts } from "./types";

export const LABEL_PROMPT =
  "Read the nutrition label in the photo. Return only JSON with keys name, basis " +
  '("100g","100ml" or "portion"), kcal, fat, carbs, protein, sugar, salt. ' +
  "Numbers per 100 g or 100 ml, never per portion. kcal, not kJ. " +
  "Use null for anything you cannot read clearly or that is not printed; never guess. " +
  'A printed 0 is 0, not null. For "<0.12" return 0.12.';

const BASES = ["100g", "100ml", "portion"] as const;

function amount(value: unknown, max: number): number | null {
  const n = typeof value === "string" && value.trim() ? Number(value.replace(",", ".")) : value;
  return typeof n === "number" && n >= 0 && n <= max ? Math.round(n * 100) / 100 : null;
}

/** null = the answer has no usable numbers. What cannot be true is dropped rather than shown. */
export function parseLabel(answer: string): LabelFacts | null {
  let raw: Record<string, unknown>;
  try {
    raw = JSON.parse(/\{[\s\S]*\}/.exec(answer)?.[0] ?? "null");
  } catch {
    return null;
  }
  if (!raw || typeof raw !== "object") return null;
  const facts: LabelFacts = {
    name: typeof raw.name === "string" && raw.name.trim() ? raw.name.trim().slice(0, 120) : null,
    basis: BASES.find((b) => b === raw.basis) ?? null,
    kcal: amount(raw.kcal, 900),
    protein: amount(raw.protein, 100),
    fat: amount(raw.fat, 100),
    carbs: amount(raw.carbs, 100),
    sugar: amount(raw.sugar, 100),
    salt: amount(raw.salt, 100),
  };
  const { kcal, protein, fat, carbs } = facts;
  return [kcal, protein, fat, carbs].some((v) => v !== null) ? facts : null;
}

/**
 * Calories counted from the КБЖУ when they are far from the given ones, otherwise null.
 * Fibre, sweeteners and alcohol move them a little, so only a big difference is reported.
 */
export function kcalMismatch(kcal: number, protein: number, fat: number, carbs: number): number | null {
  const counted = 4 * protein + 9 * fat + 4 * carbs;
  return Math.abs(counted - kcal) > Math.max(20, 0.2 * Math.max(counted, kcal)) ? Math.round(counted) : null;
}
