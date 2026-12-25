import type { Macros } from "@/lib/nutrition";

// Reads meals from a spreadsheet: cells copied from it or a CSV file.
// Columns: Дата, Приём, Состав, ккал, Б, Ж, У. Other columns are ignored.

export type SheetMeal = {
  /** Same date and label in every import of the same sheet, so a meal is recognized the second time. */
  key: string;
  date: string; // YYYY-MM-DD
  /** "Приём 2" */
  label: string;
  composition: string;
  total: Macros;
};

export type SheetProblem = { row: number; reason: "date" | "numbers" };

export type Sheet = { meals: SheetMeal[]; problems: SheetProblem[] };

const COLUMNS = ["date", "label", "composition", "kcal", "protein", "fat", "carbs"] as const;
type Column = (typeof COLUMNS)[number];

const HEADERS: Record<Column, RegExp> = {
  date: /^дата$/,
  label: /^при[её]м/,
  composition: /^состав$/,
  kcal: /^(ккал|калории)/,
  protein: /^(б|белки)(?!\p{L})/u,
  fat: /^(ж|жиры)(?!\p{L})/u,
  carbs: /^(у|углеводы)(?!\p{L})/u,
};

const MONTHS = ["янв", "фев", "мар", "апр", "ма", "июн", "июл", "авг", "сен", "окт", "ноя", "дек"];
const MAX_KCAL = 20_000;
const MAX_GRAMS = 2_000;

/** Cells may be quoted, and a quoted cell may hold separators and line breaks. */
function parseCells(text: string): string[][] {
  const firstLine = text.slice(0, text.search(/[\r\n]|$/));
  const separator = ["\t", ";", ","].find((s) => firstLine.includes(s)) ?? "\t";
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c !== '"') cell += c;
      else if (text[i + 1] === '"') cell += text[++i];
      else quoted = false;
    } else if (c === '"' && cell === "") quoted = true;
    else if (c === separator) {
      row.push(cell);
      cell = "";
    } else if (c === "\n") {
      rows.push([...row, cell]);
      row = [];
      cell = "";
    } else if (c !== "\r") cell += c;
  }
  if (cell !== "" || row.length > 0) rows.push([...row, cell]);
  return rows.map((r) => r.map((v) => v.trim()));
}

function toKey(year: number, month: number, day: number): string | null {
  const d = new Date(Date.UTC(year, month - 1, day));
  if (year < 2000 || year > 2100 || d.getUTCMonth() !== month - 1 || d.getUTCDate() !== day) return null;
  return d.toISOString().slice(0, 10);
}

/** 2026-12-16, 16.12.2026, "16 дек. 2026 г.". 03/04/2026 can be read two ways, so it is not accepted. */
function parseDate(value: string): string | null {
  const v = value.toLowerCase();
  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(v);
  if (m) return toKey(+m[1], +m[2], +m[3]);
  m = /^(\d{1,2})\.(\d{1,2})\.(\d{4})/.exec(v);
  if (m) return toKey(+m[3], +m[2], +m[1]);
  m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(v);
  if (m) {
    const [a, b, year] = [+m[1], +m[2], +m[3]];
    if (a > 12) return toKey(year, b, a);
    return b > 12 || a === b ? toKey(year, a, b) : null;
  }
  m = /^(\d{1,2})\s+(\p{L}+)\.?\s+(\d{4})/u.exec(v);
  if (m) {
    const name = m[2];
    const month = MONTHS.findIndex((s) => name.startsWith(s));
    return month >= 0 ? toKey(+m[3], month + 1, +m[1]) : null;
  }
  return null;
}

/** "1 292,5", "1292.5" and "1.292,5" are the same number. Empty or not a number = null. */
function parseCellNumber(value: string): number | null {
  let v = value.replace(/\s/g, "");
  if (v.includes(",")) v = v.replaceAll(".", "").replace(",", ".");
  return /^\d+(\.\d+)?$/.test(v) ? Number(v) : null;
}

function findColumns(row: string[]): Record<Column, number> | null {
  const names = row.map((c) => c.toLowerCase());
  const found = COLUMNS.map((c) => [c, names.findIndex((n) => HEADERS[c].test(n))] as const);
  return found.every(([, i]) => i >= 0) ? (Object.fromEntries(found) as Record<Column, number>) : null;
}

export function parseSheet(text: string): Sheet {
  const rows = parseCells(text.replace(/^\uFEFF/, ""));
  const headerIndex = rows.findIndex((r) => findColumns(r) !== null);
  // Copied without the header: the columns go in the usual order.
  const columns =
    headerIndex >= 0
      ? findColumns(rows[headerIndex])!
      : (Object.fromEntries(COLUMNS.map((c, i) => [c, i])) as Record<Column, number>);

  const meals: SheetMeal[] = [];
  const problems: SheetProblem[] = [];
  const seen = new Map<string, number>();
  rows.forEach((row, i) => {
    if (i <= headerIndex) return;
    const cell = (c: Column) => row[columns[c]] ?? "";
    if (COLUMNS.every((c) => cell(c) === "")) return;

    const date = parseDate(cell("date"));
    if (!date) {
      problems.push({ row: i + 1, reason: "date" });
      return;
    }
    const [kcal, protein, fat, carbs] = (["kcal", "protein", "fat", "carbs"] as const).map((c) =>
      parseCellNumber(cell(c)),
    );
    if (
      kcal === null ||
      protein === null ||
      fat === null ||
      carbs === null ||
      kcal > MAX_KCAL ||
      Math.max(protein, fat, carbs) > MAX_GRAMS
    ) {
      problems.push({ row: i + 1, reason: "numbers" });
      return;
    }
    const label = cell("label");
    const base = `${date}|${label.toLowerCase()}`;
    const count = (seen.get(base) ?? 0) + 1;
    seen.set(base, count);
    meals.push({
      key: count === 1 ? base : `${base}|${count}`,
      date,
      label,
      composition: cell("composition").replace(/\s+/g, " "),
      total: { kcal, protein, fat, carbs },
    });
  });
  return { meals, problems };
}
