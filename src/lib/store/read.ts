import type { SupabaseClient } from "@supabase/supabase-js";
import { addDays, toDateKey } from "@/lib/dates";
import type { DiaryEntry } from "@/lib/diary/types";
import type { CatalogFood } from "@/lib/foods/types";
import type { Person } from "@/lib/household/types";
import type { Snapshot } from "./data";
import { RemoteError, TABLES, unwrap, type Result } from "./database";
import * as rows from "./rows";

// Reading the tables: what the app sees is what the policies of the database let through.

const PAGE = 1000; // Supabase returns at most 1000 rows per request by default.
const MAX_MOVES = 1000; // The latest ones: enough for history and undoing an entry.
const PRICE_DAYS_BACK = 400; // Purchases with a price are read for longer, to sum up the spending of a year.
const WATER_DAYS_BACK = 60;
const PLANNED_DAYS_BACK = 14; // The plan of the last week can be repeated.
const PLAN_DAYS_BACK = 7;

const daysAgo = (days: number) => addDays(toDateKey(new Date()), -days);

async function readAll<T>(page: (from: number, to: number) => PromiseLike<unknown>): Promise<T[]> {
  const all: T[] = [];
  for (;;) {
    const next = unwrap((await page(all.length, all.length + PAGE - 1)) as Result<T[] | null>);
    all.push(...next);
    if (next.length < PAGE) return all;
  }
}

type Query = {
  /** Column and value that the rows must have. */
  of: [string, string | null];
  /** Column and the earliest value. */
  since?: [string, string];
  /** The last one must be unique, or pages could repeat a row and miss another. */
  order: string[];
};

const BY_TIME = ["created_at", "id"];

function readRows<T>(
  db: SupabaseClient,
  kind: keyof typeof TABLES,
  columns: string,
  { of: [column, value], since, order }: Query,
): Promise<T[]> {
  return readAll<T>((from, to) => {
    const table = db.from(TABLES[kind]).select(columns);
    let query = value === null ? table.is(column, null) : table.eq(column, value);
    if (since) query = query.gte(...since);
    for (const by of order) query = query.order(by);
    return query.range(from, to);
  });
}

/** null = the family_and_trainer migration has not been run: the rest of the app works without it. */
async function readPeople(db: SupabaseClient): Promise<Person[] | null> {
  const result = (await db.rpc("household_people")) as Result<rows.PersonRow[]>;
  if (result.error && result.status === 404) return null;
  return unwrap(result).map((p) => ({ id: p.user_id, name: p.name, role: p.role }));
}

type Shared = Pick<Snapshot, "people" | "usedFoods" | "reservations" | "plan" | "planRecipes">;

/** What comes from other people: the family and trainers. */
async function readShared(db: SupabaseClient, userId: string): Promise<Shared> {
  const people = await readPeople(db);
  if (!people) return { people, usedFoods: [], reservations: [], plan: [], planRecipes: [] };
  const [foods, reservations, plan, planRecipes] = await Promise.all([
    readAll<rows.FoodRow>((from, to) => db.rpc("used_foods").select(rows.FOOD_COLUMNS).order("id").range(from, to)),
    // Everything the policies let through belongs to the household.
    readAll<rows.ReservationRow>((from, to) =>
      db.from(TABLES.reservation).select(rows.RESERVATION_COLUMNS).order("created_at").order("id").range(from, to),
    ),
    readRows<rows.PlanRow>(db, "planItem", rows.PLAN_COLUMNS, {
      of: ["client_id", userId],
      since: ["plan_date", daysAgo(PLAN_DAYS_BACK)],
      order: ["position", ...BY_TIME],
    }),
    readAll<rows.PlanRecipeRow>((from, to) => db.rpc("plan_recipes").order("id").range(from, to)),
  ]);
  return {
    people,
    usedFoods: foods.map(rows.rowToFood),
    reservations: reservations.map(rows.rowToReservation),
    plan: plan.map(rows.rowToPlanItem),
    planRecipes: planRecipes.map(({ items, ...r }) =>
      rows.rowToRecipe({ ...r, recipe_items: items.map((i, position) => ({ ...i, position })) }),
    ),
  };
}

/** `none` when the tables are not there yet, because a migration has not been run. */
async function orWithout<T>(read: Promise<T>, none: T): Promise<T> {
  try {
    return await read;
  } catch (e) {
    if (e instanceof RemoteError && e.status === 404) return none;
    throw e;
  }
}

type Extended = Pick<Snapshot, "extended" | "weights" | "templates" | "planned">;
const NOT_EXTENDED: Extended = { extended: false, weights: [], templates: [], planned: [] };

/** The tables of the weight_templates_expiry_plan migration. */
async function readExtended(db: SupabaseClient, userId: string): Promise<Extended> {
  const of: Query["of"] = ["user_id", userId];
  const [weights, templates, planned] = await Promise.all([
    readRows<rows.WeightRow>(db, "weight", rows.WEIGHT_COLUMNS, { of, order: ["entry_date"] }),
    readRows<rows.TemplateRow>(db, "template", rows.TEMPLATE_COLUMNS, { of, order: BY_TIME }),
    readRows<rows.PlannedRow>(db, "planned", rows.PLANNED_COLUMNS, {
      of,
      since: ["plan_date", daysAgo(PLANNED_DAYS_BACK)],
      order: BY_TIME,
    }),
  ]);
  return {
    extended: true,
    weights: weights.map((w) => ({ id: w.id, date: w.entry_date, kg: w.kg, createdAt: w.created_at })),
    templates: templates.map(({ created_at, ...t }) => ({ ...t, createdAt: created_at })),
    planned: planned.map(rows.rowToPlanned),
  };
}

type Tracked = Pick<Snapshot, "tracked" | "water" | "measurements"> & { waterGoalMl: number | null };
const NOT_TRACKED: Tracked = { tracked: false, water: [], measurements: [], waterGoalMl: null };

/** The tables of the water_measurements_diary_reminder migration. */
async function readTracked(db: SupabaseClient, userId: string): Promise<Tracked> {
  const of: Query["of"] = ["user_id", userId];
  // The tables first: without them the column is missing too, and that is another kind of error.
  const [water, measurements] = await Promise.all([
    readRows<rows.WaterRow>(db, "water", rows.WATER_COLUMNS, {
      of,
      since: ["entry_date", daysAgo(WATER_DAYS_BACK)],
      order: BY_TIME,
    }),
    readRows<rows.MeasurementRow>(db, "measurement", rows.MEASUREMENT_COLUMNS, { of, order: ["entry_date"] }),
  ]);
  const goals = unwrap(
    (await db.from(TABLES.profile).select("water_goal_ml").eq("user_id", userId)) as Result<
      { water_goal_ml: number | null }[]
    >,
  );
  return {
    tracked: true,
    water: water.map((w) => ({ id: w.id, date: w.entry_date, ml: w.ml, createdAt: w.created_at })),
    measurements: measurements.map(({ entry_date, created_at, ...m }) => ({
      ...m,
      date: entry_date,
      createdAt: created_at,
    })),
    waterGoalMl: goals[0]?.water_goal_ml ?? null,
  };
}

type Stock = Pick<Snapshot, "pantry" | "moves" | "shopping">;

async function readStock(db: SupabaseClient, householdId: string | null, extended: boolean | null): Promise<Stock> {
  if (!householdId) return { pantry: [], moves: [], shopping: [] };
  const of: Query["of"] = ["household_id", householdId];
  const movesOfHousehold = () =>
    db
      .from(TABLES.move)
      .select(`${rows.MOVE_COLUMNS}, pantry_items!inner(household_id)`)
      .eq("pantry_items.household_id", householdId);
  const [pantry, latest, priced, shopping] = await Promise.all([
    readRows<rows.PantryItemRow>(db, "pantryItem", rows.PANTRY_COLUMNS + (extended ? ", batches" : ""), {
      of,
      order: ["id"],
    }),
    movesOfHousehold()
      .order("created_at", { ascending: false })
      .order("id")
      .limit(MAX_MOVES)
      .then((result) => unwrap(result as unknown as Result<rows.MoveRow[]>)),
    readAll<rows.MoveRow>((from, to) =>
      movesOfHousehold()
        .not("price_cents", "is", null)
        .gte("created_at", daysAgo(PRICE_DAYS_BACK))
        .order("created_at")
        .order("id")
        .range(from, to),
    ),
    readRows<rows.ShoppingRow>(db, "shopping", rows.SHOPPING_COLUMNS, { of, order: BY_TIME }),
  ]);
  const latestIds = new Set(latest.map((m) => m.id));
  return {
    pantry: pantry.map(rows.rowToPantryItem),
    moves: [...priced.filter((m) => !latestIds.has(m.id)), ...latest.reverse()].map(rows.rowToMove),
    shopping: shopping.map(rows.rowToShopping),
  };
}

type EntryRow = rows.EntryRow & { updated_at: string };

/** The diary as it was read last. It is by far the longest table, so after that only what is new in it is read. */
let known: { userId: string; readTo: string; entries: Map<string, DiaryEntry> } | null = null;
/** A row may be saved a little later than its time says. */
const OVERLAP_MS = 5 * 60 * 1000;

const compare = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

async function readEntries(db: SupabaseClient, userId: string): Promise<DiaryEntry[]> {
  const read = (since?: string) =>
    readRows<EntryRow>(db, "entry", `${rows.ENTRY_COLUMNS}, updated_at`, {
      of: ["user_id", userId],
      ...(since && { since: ["updated_at", since] }),
      order: BY_TIME,
    });
  const remember = (old: Iterable<[string, DiaryEntry]>, fresh: EntryRow[], readTo = "") => {
    const entries = new Map(old);
    for (const row of fresh) {
      entries.set(row.id, rows.rowToEntry(row));
      if (row.updated_at > readTo) readTo = row.updated_at;
    }
    known = { userId, readTo, entries };
    // As the database sorts them.
    return [...entries.values()].sort((a, b) => compare(a.createdAt, b.createdAt) || compare(a.id, b.id));
  };

  const last = known;
  if (last?.userId === userId && last.readTo) {
    const since = new Date(Date.parse(last.readTo) - OVERLAP_MS).toISOString();
    const [fresh, { count, error }] = await Promise.all([
      read(since),
      db.from(TABLES.entry).select("id", { count: "exact", head: true }).eq("user_id", userId),
    ]);
    const entries = remember(last.entries, fresh, last.readTo);
    // Nothing tells what was deleted. If the number is right, nothing was.
    if (!error && count === entries.length) return entries;
  }
  return remember([], await read());
}

export async function readSnapshot(db: SupabaseClient, userId: string): Promise<Snapshot> {
  const own: Query = { of: ["user_id", userId], order: BY_TIME };
  const [profiles, shared, extra, { waterGoalMl, ...tracking }, meals, foods, recipes, entries] = await Promise.all([
    db.from(TABLES.profile).select(rows.PROFILE_COLUMNS).eq("user_id", userId) as unknown as Promise<
      Result<rows.ProfileRow[]>
    >,
    readShared(db, userId),
    orWithout(readExtended(db, userId), NOT_EXTENDED),
    orWithout(readTracked(db, userId), NOT_TRACKED),
    readRows<rows.MealRow>(db, "meal", rows.MEAL_COLUMNS, { ...own, order: ["position", ...BY_TIME] }),
    readRows<rows.FoodRow>(db, "food", rows.FOOD_COLUMNS, { of: ["owner_id", userId], order: BY_TIME }),
    readRows<rows.RecipeRow>(db, "recipe", rows.RECIPE_COLUMNS, { of: ["owner_id", userId], order: BY_TIME }),
    readEntries(db, userId),
  ]);
  const profile = { ...rows.rowToProfile(unwrap(profiles)[0]), waterGoalMl };
  return {
    ...shared,
    ...extra,
    ...tracking,
    ...(await readStock(db, profile.householdId, extra.extended)),
    meals: meals.map((m) => ({ id: m.id, key: null, name: m.name, position: m.position })),
    foods: foods.map(rows.rowToFood),
    recipes: recipes.map(rows.rowToRecipe),
    entries,
    profile,
  };
}

/** Base foods that belong to nobody. search_terms comes with the base_foods migration. */
export async function readSharedFoods(db: SupabaseClient): Promise<CatalogFood[]> {
  const foods = await readRows<rows.FoodRow & { search_terms: string | null }>(
    db,
    "food",
    `${rows.FOOD_COLUMNS}, search_terms`,
    { of: ["owner_id", null], order: ["id"] },
  );
  return foods.map((r) => ({ ...rows.rowToFood(r), terms: r.search_terms }));
}
