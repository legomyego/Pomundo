/** Accepts "12,5" as well as "12.5". Empty = null, invalid or negative = NaN. */
export function parseNumber(value: string): number | null {
  const v = value.trim().replace(",", ".");
  if (v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 ? n : NaN;
}

export function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

/** A number for a field, with a comma as people here type it. null = empty. */
export const formatInput = (value: number | null | undefined): string =>
  value === null || value === undefined ? "" : String(round2(value)).replace(".", ",");
