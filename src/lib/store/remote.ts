import type { SupabaseClient } from "@supabase/supabase-js";
import type { DiaryEntry, MealSlot } from "@/lib/diary/types";
import type { CatalogFood, Food } from "@/lib/foods/types";
import type { Macros } from "@/lib/nutrition";
import type { PendingChange, Snapshot } from "./data";
import { databaseMealName } from "./import";

// Reading and writing the tables from supabase/migrations.

const TABLES = { meal: "meal_slots", food: "foods", entry: "diary_entries" } as const;
const PAGE = 1000; // Supabase returns at most 1000 rows per request by default.
const BATCH = 200;

export class RemoteError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
  /** The request did not get through, as opposed to being refused. */
  get isOffline(): boolean {
    return this.status === 0;
  }
  /** The database refused this very row; the others may still be fine. */
  get isRowRejected(): boolean {
    return this.status === 400 || this.status === 403 || this.status === 409;
  }
}

type Result<T> = { data: T; error: { code?: string; message: string } | null; status: number };

function unwrap<T>({ data, error, status }: Result<T>): NonNullable<T> {
  if (error) throw new RemoteError(status, `${error.code ?? status}: ${error.message}`);
  return data as NonNullable<T>;
}

function mealToRow(m: MealSlot, userId: string) {
  return { id: m.id, user_id: userId, name: databaseMealName(m), position: m.position };
}

function foodToRow(f: Food, userId: string) {
  return {
    id: f.id,
    owner_id: userId,
    name: f.name,
    brand: f.brand,
    barcode: f.barcode,
    state: f.state ?? null,
    kcal: f.kcal,
    protein: f.protein,
    fat: f.fat,
    carbs: f.carbs,
    fiber: f.fiber,
    sugar: f.sugar,
    salt: f.salt,
    package_grams: f.packageGrams,
    source: f.source,
    source_ref: f.sourceRef,
    created_at: f.createdAt,
  };
}

function entryToRow(e: DiaryEntry, userId: string) {
  return {
    id: e.id,
    user_id: userId,
    entry_date: e.date,
    meal_slot_id: e.mealId,
    food_id: e.foodId ?? null,
    grams: e.grams ?? null,
    state: e.state ?? null,
    kcal: e.kcal,
    protein: e.protein,
    fat: e.fat,
    carbs: e.carbs,
    note: e.note,
    created_at: e.createdAt,
  };
}

type MealRow = Pick<ReturnType<typeof mealToRow>, "id" | "name" | "position">;
type FoodRow = Omit<ReturnType<typeof foodToRow>, "owner_id" | "source"> & { source: string };
type EntryRow = Omit<ReturnType<typeof entryToRow>, "user_id">;

const MEAL_COLUMNS = "id, name, position";
const FOOD_COLUMNS =
  "id, name, brand, barcode, state, kcal, protein, fat, carbs, fiber, sugar, salt, package_grams, source, source_ref, created_at";
const ENTRY_COLUMNS =
  "id, entry_date, meal_slot_id, food_id, grams, state, kcal, protein, fat, carbs, note, created_at";

/** Sources the app does not tell apart, such as "import", are shown as the user's own. */
function toSource(source: string): Food["source"] {
  return source === "off" || source === "usda" ? source : "user";
}

function rowToFood(r: FoodRow): Food {
  return {
    id: r.id,
    name: r.name,
    brand: r.brand,
    barcode: r.barcode,
    state: r.state,
    kcal: r.kcal,
    protein: r.protein,
    fat: r.fat,
    carbs: r.carbs,
    fiber: r.fiber,
    sugar: r.sugar,
    salt: r.salt,
    packageGrams: r.package_grams,
    source: toSource(r.source),
    sourceRef: r.source_ref,
    createdAt: r.created_at,
  };
}

function rowToEntry(r: EntryRow): DiaryEntry {
  return {
    id: r.id,
    date: r.entry_date,
    mealId: r.meal_slot_id,
    note: r.note,
    ...(r.food_id && r.grams !== null && { foodId: r.food_id, grams: r.grams }),
    ...(r.state && { state: r.state }),
    kcal: r.kcal,
    protein: r.protein,
    fat: r.fat,
    carbs: r.carbs,
    createdAt: r.created_at,
  };
}

async function readAll<T>(page: (from: number, to: number) => PromiseLike<Result<T[] | null>>): Promise<T[]> {
  const rows: T[] = [];
  for (;;) {
    const next = unwrap(await page(rows.length, rows.length + PAGE - 1));
    rows.push(...next);
    if (next.length < PAGE) return rows;
  }
}

export async function readSnapshot(db: SupabaseClient, userId: string): Promise<Snapshot> {
  const [meals, foods, entries, profiles] = await Promise.all([
    readAll<MealRow>((from, to) =>
      db
        .from(TABLES.meal)
        .select(MEAL_COLUMNS)
        .eq("user_id", userId)
        .order("position")
        .order("created_at")
        .order("id")
        .range(from, to),
    ),
    readAll<FoodRow>((from, to) =>
      db.from(TABLES.food).select(FOOD_COLUMNS).eq("owner_id", userId).order("created_at").order("id").range(from, to),
    ),
    readAll<EntryRow>((from, to) =>
      db.from(TABLES.entry).select(ENTRY_COLUMNS).eq("user_id", userId).order("created_at").order("id").range(from, to),
    ),
    db
      .from("profiles")
      .select("kcal:kcal_target, protein:protein_target_g, fat:fat_target_g, carbs:carbs_target_g")
      .eq("user_id", userId)
      .then((r) => unwrap(r as Result<{ [K in keyof Macros]: number | null }[]>)),
  ]);

  const target = profiles[0];
  const hasTargets = target && Object.values(target).every((v) => v !== null);
  return {
    meals: meals.map((m) => ({ id: m.id, key: null, name: m.name, position: m.position })),
    foods: foods.map(rowToFood),
    entries: entries.map(rowToEntry),
    targets: hasTargets ? (target as Macros) : null,
  };
}

/** Base foods that belong to nobody. search_terms comes with the base_foods migration. */
export async function readSharedFoods(db: SupabaseClient): Promise<CatalogFood[]> {
  const rows = await readAll<FoodRow & { search_terms: string | null }>((from, to) =>
    db
      .from(TABLES.food)
      .select(`${FOOD_COLUMNS}, search_terms`)
      .is("owner_id", null)
      .order("id")
      .range(from, to)
      .overrideTypes<(FoodRow & { search_terms: string | null })[], { merge: false }>(),
  );
  return rows.map((r) => ({ ...rowToFood(r), terms: r.search_terms }));
}

async function send(db: SupabaseClient, userId: string, changes: PendingChange[]): Promise<void> {
  const table = db.from(TABLES[changes[0].kind]);
  if (changes[0].op === "delete") {
    unwrap(
      await table.delete().in(
        "id",
        changes.flatMap((c) => (c.op === "delete" ? [c.id] : [])),
      ).select("id"),
    );
    return;
  }
  const rows = changes.flatMap((c): object[] => {
    if (c.op === "delete") return [];
    if (c.kind === "meal") return [mealToRow(c.value, userId)];
    if (c.kind === "food") return [foodToRow(c.value, userId)];
    return [entryToRow(c.value, userId)];
  });
  unwrap(await table.upsert(rows).select("id"));
}

/**
 * Saves the changes in order, several rows per request where possible. Repeating it is safe.
 * Returns how many rows the database refused; other failures are thrown.
 */
export async function sendChanges(
  db: SupabaseClient,
  userId: string,
  outbox: PendingChange[],
  onSaved: (changes: PendingChange[]) => void,
): Promise<number> {
  let rejected = 0;
  for (let i = 0; i < outbox.length; ) {
    let end = i + 1;
    while (end < outbox.length && end - i < BATCH && outbox[end].kind === outbox[i].kind && outbox[end].op === outbox[i].op)
      end++;
    const batch = outbox.slice(i, end);
    i = end;
    try {
      await send(db, userId, batch);
      onSaved(batch);
    } catch (e) {
      if (!(e instanceof RemoteError) || !e.isRowRejected) throw e;
      // One bad row fails the whole request: find it.
      for (const change of batch) {
        try {
          await send(db, userId, [change]);
          onSaved([change]);
        } catch (single) {
          if (!(single instanceof RemoteError) || !single.isRowRejected) throw single;
          console.error("The database refused a change:", single.message);
          rejected++;
        }
      }
    }
  }
  return rejected;
}
