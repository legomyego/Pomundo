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
