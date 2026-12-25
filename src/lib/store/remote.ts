import type { SupabaseClient } from "@supabase/supabase-js";
import type { Measurement, WaterEntry } from "@/lib/body/types";
import type { DiaryEntry, MealSlot } from "@/lib/diary/types";
import type { CatalogFood, Food } from "@/lib/foods/types";
import { stableId } from "@/lib/ids";
import type { Person, Reservation } from "@/lib/household/types";
import type { PantryItem, PantryMove } from "@/lib/pantry/types";
import type { PlannedMeal } from "@/lib/planner/types";
import { reportError } from "@/lib/problems/report";
import type { Profile, ProfilePatch } from "@/lib/profile/types";
import type { Recipe } from "@/lib/recipes/types";
import type { ShoppingItem } from "@/lib/shopping/types";
import { addDays, toDateKey } from "@/lib/dates";
import type { MealTemplate } from "@/lib/templates/types";
import type { WeightEntry } from "@/lib/weight/types";
import type { PlanItem } from "@/lib/trainer/types";
import { changedId, EXTENDED_KINDS, TRACKED_KINDS, type ChangeKind, type PendingChange, type Refusal, type Snapshot } from "./data";
import { databaseMealName } from "./import";

// Reading and writing the tables from supabase/migrations.

const TABLES = {
  meal: "meal_slots",
  food: "foods",
  recipe: "recipes",
  entry: "diary_entries",
  profile: "profiles",
  pantryItem: "pantry_items",
  move: "pantry_moves",
  shopping: "shopping_list",
  reservation: "pantry_reservations",
  planItem: "plan_items",
  weight: "weight_entries",
  template: "meal_templates",
  planned: "planned_meals",
  water: "water_entries",
  measurement: "body_measurements",
} as const satisfies Record<ChangeKind, string>;

/** Rows are saved in this order, because later kinds refer to earlier ones. Deletions go last. */
const ORDER: ChangeKind[] = [
  "profile",
  "meal",
  "food",
  "recipe",
  "pantryItem",
  "entry",
  "move",
  "shopping",
  "reservation",
  "planItem",
  "weight",
  "template",
  "planned",
  "water",
  "measurement",
];

const PAGE = 1000; // Supabase returns at most 1000 rows per request by default.
const BATCH = 200;
const MAX_MOVES = 1000; // The latest ones: enough for history and undoing an entry.
const PRICE_DAYS_BACK = 400; // Purchases with a price are read for longer, to sum up the spending of a year.

export class RemoteError extends Error {
  constructor(
    readonly status: number,
    message: string,
    /** Of Postgres or PostgREST. */
    readonly code?: string,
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
  /** The value itself is wrong or belongs to somebody else. A missing column or a right is not the fault of the row. */
  get isFinal(): boolean {
    return /^(22|23)/.test(this.code ?? "") || (this.code === "42501" && /row-level security/.test(this.message));
  }
  get isLink(): boolean {
    return this.code === "23503";
  }
}

type Result<T> = { data: T; error: { code?: string; message: string } | null; status: number };

function unwrap<T>({ data, error, status }: Result<T>): NonNullable<T> {
  if (error) throw new RemoteError(status, `${error.code ?? status}: ${error.message}`, error.code);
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
    piece_grams: f.pieceGrams ?? null,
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
    recipe_id: e.recipeId ?? null,
    grams: e.grams ?? null,
    state: e.state ?? null,
    kcal: e.kcal,
    protein: e.protein,
    fat: e.fat,
    carbs: e.carbs,
    note: e.note,
    from_pantry: e.fromPantry ?? false,
    source_text: e.sourceText ?? null,
    created_at: e.createdAt,
  };
}

function recipeToRow(r: Recipe, userId: string) {
  return {
    id: r.id,
    owner_id: userId,
    name: r.name,
    servings: r.servings,
    total_grams: r.totalGrams,
    notes: r.notes,
    created_at: r.createdAt,
  };
}

function recipeItemsToRows(r: Recipe) {
  return r.items.map((item, position) => ({
    id: stableId(`recipe|${r.id}|${position}`),
    recipe_id: r.id,
    food_id: item.foodId,
    grams: item.grams,
    position,
  }));
}

/** Only what the change has: the rest of the profile may be newer in the database. */
function profileToRow({ targets, ...p }: ProfilePatch, tracked: boolean) {
  const row = {
    display_name: p.displayName,
    locale: p.locale,
    sex: p.sex,
    birth_date: p.birthDate,
    height_cm: p.heightCm,
    weight_kg: p.weightKg,
    activity: p.activity,
    goal: p.goal,
    ...(tracked && { water_goal_ml: p.waterGoalMl }),
    ...(targets !== undefined && {
      kcal_target: targets && Math.round(targets.kcal),
      protein_target_g: targets && targets.protein,
      fat_target_g: targets && targets.fat,
      carbs_target_g: targets && targets.carbs,
    }),
  };
  return Object.fromEntries(Object.entries(row).filter(([, value]) => value !== undefined));
}

/** grams_left is left out on purpose: only pantry_moves change it. */
function pantryItemToRow(i: PantryItem, { householdId, extended }: Saver) {
  return {
    id: i.id,
    household_id: householdId,
    food_id: i.foodId,
    package_grams: i.packageGrams,
    low_threshold_grams: i.lowThresholdGrams,
    ...(extended && { batches: i.batches ?? [] }),
    created_at: i.createdAt,
  };
}

function moveToRow(m: PantryMove, userId: string) {
  return {
    id: m.id,
    pantry_item_id: m.itemId,
    user_id: userId,
    delta_grams: m.deltaGrams,
    reason: m.reason,
    diary_entry_id: m.diaryEntryId,
    price_cents: m.priceCents,
    created_at: m.createdAt,
  };
}

function shoppingToRow(s: ShoppingItem, householdId: string | null) {
  return {
    id: s.id,
    household_id: householdId,
    food_id: s.foodId,
    text: s.text,
    qty_grams: s.grams,
    done: s.done,
    created_at: s.createdAt,
  };
}

/** The user is known only if the reservation was made here: another person's one keeps its owner. */
function reservationToRow(r: Reservation, userId: string) {
  return {
    id: r.id,
    pantry_item_id: r.itemId,
    user_id: r.userId ?? userId,
    grams: r.grams,
    recipe_id: r.recipeId,
    label: r.label,
    planned_for: r.plannedFor,
    created_at: r.createdAt,
  };
}

function weightToRow(w: WeightEntry, userId: string) {
  return { id: w.id, user_id: userId, entry_date: w.date, kg: w.kg, created_at: w.createdAt };
}

function templateToRow(t: MealTemplate, userId: string) {
  return { id: t.id, user_id: userId, kind: t.kind, name: t.name, items: t.items, created_at: t.createdAt };
}

function plannedToRow(p: PlannedMeal, userId: string) {
  return {
    id: p.id,
    user_id: userId,
    plan_date: p.date,
    meal_slot_id: p.mealId,
    name: p.name,
    food_id: p.foodId,
    recipe_id: p.recipeId,
    grams: p.grams,
    state: p.state,
    kcal: p.kcal,
    protein: p.protein,
    fat: p.fat,
    carbs: p.carbs,
    buy: p.buy,
    eaten: p.eaten,
    created_at: p.createdAt,
  };
}

function waterToRow(w: WaterEntry, userId: string) {
  return { id: w.id, user_id: userId, entry_date: w.date, ml: w.ml, created_at: w.createdAt };
}

function measurementToRow({ id, date, createdAt, waist, chest, hips, thigh, arm }: Measurement, userId: string) {
  return { id, user_id: userId, entry_date: date, waist, chest, hips, thigh, arm, created_at: createdAt };
}

type WaterRow = Omit<ReturnType<typeof waterToRow>, "user_id">;
type MeasurementRow = Omit<ReturnType<typeof measurementToRow>, "user_id">;
type WeightRow = Omit<ReturnType<typeof weightToRow>, "user_id">;
type TemplateRow = Omit<ReturnType<typeof templateToRow>, "user_id">;
type PlannedRow = Omit<ReturnType<typeof plannedToRow>, "user_id">;
type RecipeRow = Omit<ReturnType<typeof recipeToRow>, "owner_id"> & {
  recipe_items: { food_id: string; grams: number; position: number }[];
};
type PantryItemRow = Omit<ReturnType<typeof pantryItemToRow>, "household_id"> & { grams_left: number };
/** Without a user: that person has deleted the account. */
type MoveRow = Omit<ReturnType<typeof moveToRow>, "user_id"> & { user_id: string | null };
type ReservationRow = ReturnType<typeof reservationToRow>;
export type PlanRow = {
  id: string;
  plan_date: string;
  meal: string;
  name: string;
  food_id: string | null;
  recipe_id: string | null;
  grams: number | null;
  state: PlanItem["state"];
  kcal: number;
  protein: number;
  fat: number;
  carbs: number;
  eaten: boolean;
  created_at: string;
};
type PlanRecipeRow = Omit<RecipeRow, "recipe_items"> & { items: { food_id: string; grams: number }[] };
type PersonRow = { user_id: string; name: string | null; role: Person["role"] };
type ShoppingRow = Omit<ReturnType<typeof shoppingToRow>, "household_id">;
type ProfileRow = {
  display_name: string | null;
  sex: Profile["sex"];
  birth_date: string | null;
  height_cm: number | null;
  weight_kg: number | null;
  activity: Profile["activity"];
  goal: Profile["goal"];
  kcal_target: number | null;
  protein_target_g: number | null;
  fat_target_g: number | null;
  carbs_target_g: number | null;
  default_household_id: string | null;
};
type MealRow = Pick<ReturnType<typeof mealToRow>, "id" | "name" | "position">;
type FoodRow = Omit<ReturnType<typeof foodToRow>, "owner_id" | "source"> & { source: string };
type EntryRow = Omit<ReturnType<typeof entryToRow>, "user_id">;

const MEAL_COLUMNS = "id, name, position";
const FOOD_COLUMNS =
  "id, name, brand, barcode, state, kcal, protein, fat, carbs, fiber, sugar, salt, package_grams, piece_grams, source, source_ref, created_at";
const ENTRY_COLUMNS =
  "id, entry_date, meal_slot_id, food_id, recipe_id, grams, state, kcal, protein, fat, carbs, note, from_pantry, source_text, created_at";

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
    pieceGrams: r.piece_grams,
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
    ...(r.grams !== null && { grams: r.grams }),
    ...(r.food_id && { foodId: r.food_id }),
    ...(r.recipe_id && { recipeId: r.recipe_id }),
    ...(r.state && { state: r.state }),
    kcal: r.kcal,
    protein: r.protein,
    fat: r.fat,
    carbs: r.carbs,
    ...(r.from_pantry && { fromPantry: true }),
    ...(r.source_text && { sourceText: r.source_text }),
    createdAt: r.created_at,
  };
}

const PROFILE_COLUMNS =
  "display_name, sex, birth_date, height_cm, weight_kg, activity, goal, kcal_target, protein_target_g, fat_target_g, carbs_target_g, default_household_id";
const RECIPE_COLUMNS = "id, name, servings, total_grams, notes, created_at, recipe_items(food_id, grams, position)";
const PANTRY_COLUMNS = "id, food_id, grams_left, package_grams, low_threshold_grams, created_at";
const WATER_COLUMNS = "id, entry_date, ml, created_at";
const WATER_DAYS_BACK = 60;
const MEASUREMENT_COLUMNS = "id, entry_date, waist, chest, hips, thigh, arm, created_at";
const WEIGHT_COLUMNS = "id, entry_date, kg, created_at";
const TEMPLATE_COLUMNS = "id, kind, name, items, created_at";
const PLANNED_COLUMNS =
  "id, plan_date, meal_slot_id, name, food_id, recipe_id, grams, state, kcal, protein, fat, carbs, buy, eaten, created_at";
const PLANNED_DAYS_BACK = 14; // The plan of the last week can be repeated.
const MOVE_COLUMNS = "id, pantry_item_id, user_id, delta_grams, reason, diary_entry_id, price_cents, created_at";
const RESERVATION_COLUMNS = "id, pantry_item_id, user_id, grams, recipe_id, label, planned_for, created_at";
export const PLAN_COLUMNS =
  "id, plan_date, meal, name, food_id, recipe_id, grams, state, kcal, protein, fat, carbs, eaten, created_at";
const PLAN_DAYS_BACK = 7;
const SHOPPING_COLUMNS = "id, food_id, text, qty_grams, done, created_at";

function rowToRecipe(r: RecipeRow): Recipe {
  return {
    id: r.id,
    name: r.name,
    servings: r.servings,
    totalGrams: r.total_grams,
    notes: r.notes,
    items: r.recipe_items.sort((a, b) => a.position - b.position).map((i) => ({ foodId: i.food_id, grams: i.grams })),
    createdAt: r.created_at,
  };
}

function rowToProfile(r: ProfileRow | undefined): Profile {
  const kcal = r?.kcal_target ?? null;
  const protein = r?.protein_target_g ?? null;
  const fat = r?.fat_target_g ?? null;
  const carbs = r?.carbs_target_g ?? null;
  return {
    displayName: r?.display_name ?? null,
    sex: r?.sex ?? null,
    birthDate: r?.birth_date ?? null,
    heightCm: r?.height_cm ?? null,
    weightKg: r?.weight_kg ?? null,
    activity: r?.activity ?? null,
    goal: r?.goal ?? null,
    targets: kcal !== null && protein !== null && fat !== null && carbs !== null ? { kcal, protein, fat, carbs } : null,
    waterGoalMl: null, // Read by readTracked().
    householdId: r?.default_household_id ?? null,
  };
}

function rowToMove(r: MoveRow): PantryMove {
  return {
    id: r.id,
    itemId: r.pantry_item_id,
    deltaGrams: r.delta_grams,
    reason: r.reason,
    diaryEntryId: r.diary_entry_id,
    priceCents: r.price_cents,
    userId: r.user_id,
    createdAt: r.created_at,
  };
}

export function rowToPlanItem(r: PlanRow): PlanItem {
  return {
    id: r.id,
    date: r.plan_date,
    meal: r.meal,
    name: r.name,
    foodId: r.food_id,
    recipeId: r.recipe_id,
    grams: r.grams,
    state: r.state,
    kcal: r.kcal,
    protein: r.protein,
    fat: r.fat,
    carbs: r.carbs,
    eaten: r.eaten,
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

/** null = the family_and_trainer migration has not been run: the rest of the app works without it. */
async function readPeople(db: SupabaseClient): Promise<Person[] | null> {
  const result = (await db.rpc("household_people")) as Result<PersonRow[]>;
  if (result.error && result.status === 404) return null;
  return unwrap(result).map((p) => ({ id: p.user_id, name: p.name, role: p.role }));
}

type Shared = Pick<Snapshot, "people" | "usedFoods" | "reservations" | "plan" | "planRecipes">;

/** What comes from other people: the family and trainers. */
async function readShared(db: SupabaseClient, userId: string): Promise<Shared> {
  const people = await readPeople(db);
  if (!people) return { people, usedFoods: [], reservations: [], plan: [], planRecipes: [] };
  const [foods, reservations, plan, planRecipes] = await Promise.all([
    readAll<FoodRow>(
      (from, to) =>
        db.rpc("used_foods").select(FOOD_COLUMNS).order("id").range(from, to) as unknown as PromiseLike<
          Result<FoodRow[]>
        >,
    ),
    // Everything the policies let through belongs to the household.
    readAll<ReservationRow>((from, to) =>
      db.from(TABLES.reservation).select(RESERVATION_COLUMNS).order("created_at").order("id").range(from, to),
    ),
    readAll<PlanRow>((from, to) =>
      db
        .from(TABLES.planItem)
        .select(PLAN_COLUMNS)
        .eq("client_id", userId)
        .gte("plan_date", addDays(toDateKey(new Date()), -PLAN_DAYS_BACK))
        .order("position")
        .order("created_at")
        .order("id")
        .range(from, to),
    ),
    readAll<PlanRecipeRow>((from, to) => db.rpc("plan_recipes").order("id").range(from, to)),
  ]);
  return {
    people,
    usedFoods: foods.map(rowToFood),
    reservations: reservations.map((r) => ({
      id: r.id,
      itemId: r.pantry_item_id,
      userId: r.user_id,
      grams: r.grams,
      recipeId: r.recipe_id,
      label: r.label,
      plannedFor: r.planned_for,
      createdAt: r.created_at,
    })),
    plan: plan.map(rowToPlanItem),
    planRecipes: planRecipes.map(({ items, ...r }) =>
      rowToRecipe({ ...r, recipe_items: items.map((i, position) => ({ ...i, position })) }),
    ),
  };
}

type Extended = Pick<Snapshot, "extended" | "weights" | "templates" | "planned">;

/** extended = false: the weight_templates_expiry_plan migration has not been run, the rest works without it. */
async function readExtended(db: SupabaseClient, userId: string): Promise<Extended> {
  try {
    const [weights, templates, planned] = await Promise.all([
      readAll<WeightRow>((from, to) =>
        db.from(TABLES.weight).select(WEIGHT_COLUMNS).eq("user_id", userId).order("entry_date").range(from, to),
      ),
      readAll<TemplateRow>((from, to) =>
        db
          .from(TABLES.template)
          .select(TEMPLATE_COLUMNS)
          .eq("user_id", userId)
          .order("created_at")
          .order("id")
          .range(from, to),
      ),
      readAll<PlannedRow>((from, to) =>
        db
          .from(TABLES.planned)
          .select(PLANNED_COLUMNS)
          .eq("user_id", userId)
          .gte("plan_date", addDays(toDateKey(new Date()), -PLANNED_DAYS_BACK))
          .order("created_at")
          .order("id")
          .range(from, to),
      ),
    ]);
    return {
      extended: true,
      weights: weights.map((w) => ({ id: w.id, date: w.entry_date, kg: w.kg, createdAt: w.created_at })),
      templates: templates.map((t) => ({
        id: t.id,
        kind: t.kind,
        name: t.name,
        items: t.items,
        createdAt: t.created_at,
      })),
      planned: planned.map((p) => ({
        id: p.id,
        date: p.plan_date,
        mealId: p.meal_slot_id,
        name: p.name,
        foodId: p.food_id,
        recipeId: p.recipe_id,
        grams: p.grams,
        state: p.state,
        kcal: p.kcal,
        protein: p.protein,
        fat: p.fat,
        carbs: p.carbs,
        buy: p.buy,
        eaten: p.eaten,
        createdAt: p.created_at,
      })),
    };
  } catch (e) {
    if (!(e instanceof RemoteError) || e.status !== 404) throw e;
    return { extended: false, weights: [], templates: [], planned: [] };
  }
}

type Tracked = Pick<Snapshot, "tracked" | "water" | "measurements"> & { waterGoalMl: number | null };

/** tracked = false: the water_measurements_diary_reminder migration has not been run. */
async function readTracked(db: SupabaseClient, userId: string): Promise<Tracked> {
  try {
    // The tables first: without them the column is missing too, and that is another kind of error.
    const [water, measurements] = await Promise.all([
      readAll<WaterRow>((from, to) =>
        db
          .from(TABLES.water)
          .select(WATER_COLUMNS)
          .eq("user_id", userId)
          .gte("entry_date", addDays(toDateKey(new Date()), -WATER_DAYS_BACK))
          .order("created_at")
          .order("id")
          .range(from, to),
      ),
      readAll<MeasurementRow>((from, to) =>
        db
          .from(TABLES.measurement)
          .select(MEASUREMENT_COLUMNS)
          .eq("user_id", userId)
          .order("entry_date")
          .range(from, to),
      ),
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
  } catch (e) {
    if (!(e instanceof RemoteError) || e.status !== 404) throw e;
    return { tracked: false, water: [], measurements: [], waterGoalMl: null };
  }
}

export async function readSnapshot(db: SupabaseClient, userId: string): Promise<Snapshot> {
  const [profiles, shared, extra, { waterGoalMl, ...tracking }] = await Promise.all([
    db.from(TABLES.profile).select(PROFILE_COLUMNS).eq("user_id", userId) as unknown as Promise<Result<ProfileRow[]>>,
    readShared(db, userId),
    readExtended(db, userId),
    readTracked(db, userId),
  ]);
  const pantryColumns = extra.extended ? `${PANTRY_COLUMNS}, batches` : PANTRY_COLUMNS;
  const profile = { ...rowToProfile(unwrap(profiles)[0]), waterGoalMl };
  const household = profile.householdId;
  const ofHousehold = <T>(read: (id: string) => Promise<T[]>) => (household ? read(household) : Promise.resolve([]));

  const [meals, foods, recipes, entries, pantry, latestMoves, pricedMoves, shopping] = await Promise.all([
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
    readAll<RecipeRow>((from, to) =>
      db
        .from(TABLES.recipe)
        .select(RECIPE_COLUMNS)
        .eq("owner_id", userId)
        .order("created_at")
        .order("id")
        .range(from, to),
    ),
    readAll<EntryRow>((from, to) =>
      db.from(TABLES.entry).select(ENTRY_COLUMNS).eq("user_id", userId).order("created_at").order("id").range(from, to),
    ),
    ofHousehold((id) =>
      readAll<PantryItemRow>(
        (from, to) =>
          db
            .from(TABLES.pantryItem)
            .select(pantryColumns)
            .eq("household_id", id)
            .order("id")
            .range(from, to) as unknown as PromiseLike<Result<PantryItemRow[]>>,
      ),
    ),
    ofHousehold(async (id) =>
      unwrap(
        (await db
          .from(TABLES.move)
          .select(`${MOVE_COLUMNS}, pantry_items!inner(household_id)`)
          .eq("pantry_items.household_id", id)
          .order("created_at", { ascending: false })
          .order("id")
          .limit(MAX_MOVES)) as unknown as Result<MoveRow[]>,
      ),
    ),
    ofHousehold((id) =>
      readAll<MoveRow>(
        (from, to) =>
          db
            .from(TABLES.move)
            .select(`${MOVE_COLUMNS}, pantry_items!inner(household_id)`)
            .eq("pantry_items.household_id", id)
            .not("price_cents", "is", null)
            .gte("created_at", addDays(toDateKey(new Date()), -PRICE_DAYS_BACK))
            .order("created_at")
            .order("id")
            .range(from, to) as unknown as PromiseLike<Result<MoveRow[]>>,
      ),
    ),
    ofHousehold((id) =>
      readAll<ShoppingRow>((from, to) =>
        db
          .from(TABLES.shopping)
          .select(SHOPPING_COLUMNS)
          .eq("household_id", id)
          .order("created_at")
          .order("id")
          .range(from, to),
      ),
    ),
  ]);

  const latestIds = new Set(latestMoves.map((m) => m.id));
  const moves = [...pricedMoves.filter((m) => !latestIds.has(m.id)), ...latestMoves.reverse()];

  return {
    ...shared,
    ...extra,
    ...tracking,
    meals: meals.map((m) => ({ id: m.id, key: null, name: m.name, position: m.position })),
    foods: foods.map(rowToFood),
    recipes: recipes.map(rowToRecipe),
    entries: entries.map(rowToEntry),
    profile,
    pantry: pantry.map((i) => ({
      id: i.id,
      foodId: i.food_id,
      gramsLeft: i.grams_left,
      packageGrams: i.package_grams,
      lowThresholdGrams: i.low_threshold_grams,
      ...(i.batches?.length && { batches: i.batches }),
      createdAt: i.created_at,
    })),
    moves: moves.map(rowToMove),
    shopping: shopping.map((s) => ({
      id: s.id,
      foodId: s.food_id,
      text: s.text,
      grams: s.qty_grams,
      done: s.done,
      createdAt: s.created_at,
    })),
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

type Saver = { db: SupabaseClient; userId: string; householdId: string | null; extended: boolean; tracked: boolean };

type Put<K extends ChangeKind> = Extract<PendingChange, { op: "put"; kind: K }>;
const values = <K extends ChangeKind>(changes: PendingChange[], kind: K): Put<K>["value"][] =>
  changes.flatMap((c) => (c.op === "put" && c.kind === kind ? [c.value] : [])) as Put<K>["value"][];

async function saveRecipes(db: SupabaseClient, userId: string, recipes: Recipe[]): Promise<void> {
  unwrap(
    await db
      .from(TABLES.recipe)
      .upsert(recipes.map((r) => recipeToRow(r, userId)))
      .select("id"),
  );
  const items = recipes.flatMap(recipeItemsToRows);
  if (items.length > 0) unwrap(await db.from("recipe_items").upsert(items).select("id"));
  // Ingredients keep their places, so what is left after the last one was removed.
  for (const r of recipes) {
    unwrap(await db.from("recipe_items").delete().eq("recipe_id", r.id).gte("position", r.items.length).select("id"));
  }
}

async function send(saver: Saver, changes: PendingChange[]): Promise<void> {
  const { db, userId, householdId } = saver;
  const { kind, op } = changes[0];
  const table = db.from(TABLES[kind]);
  if (op === "delete") {
    unwrap(await table.delete().in("id", changes.map(changedId)).select("id"));
    return;
  }
  switch (kind) {
    case "reservation":
      unwrap(await table.upsert(values(changes, "reservation").map((v) => reservationToRow(v, userId))).select("id"));
      return;
    case "planItem":
      for (const eaten of [true, false]) {
        const ids = values(changes, "planItem").flatMap((v) => (v.eaten === eaten ? [v.id] : []));
        if (ids.length > 0) unwrap({ ...(await db.rpc("mark_plan_items", { p_ids: ids, p_eaten: eaten })), data: ids });
      }
      return;
    case "recipe":
      return saveRecipes(db, userId, values(changes, "recipe"));
    case "profile": {
      for (const { patch } of values(changes, "profile")) {
        const row = profileToRow(patch, saver.tracked);
        if (Object.keys(row).length === 0) continue;
        unwrap(await table.update(row).eq("user_id", userId).select("user_id"));
      }
      return;
    }
    case "move":
      // A move that is already there was counted: it must not be added again, and cannot be edited.
      unwrap(
        await table
          .upsert(
            values(changes, "move").map((m) => moveToRow(m, userId)),
            { ignoreDuplicates: true },
          )
          .select("id"),
      );
      return;
    case "meal":
      unwrap(await table.upsert(values(changes, "meal").map((v) => mealToRow(v, userId))).select("id"));
      return;
    case "food":
      unwrap(await table.upsert(values(changes, "food").map((v) => foodToRow(v, userId))).select("id"));
      return;
    case "entry":
      unwrap(await table.upsert(values(changes, "entry").map((v) => entryToRow(v, userId))).select("id"));
      return;
    case "pantryItem":
      unwrap(await table.upsert(values(changes, "pantryItem").map((v) => pantryItemToRow(v, saver))).select("id"));
      return;
    case "weight":
      unwrap(await table.upsert(values(changes, "weight").map((v) => weightToRow(v, userId))).select("id"));
      return;
    case "template":
      unwrap(await table.upsert(values(changes, "template").map((v) => templateToRow(v, userId))).select("id"));
      return;
    case "planned":
      unwrap(await table.upsert(values(changes, "planned").map((v) => plannedToRow(v, userId))).select("id"));
      return;
    case "water":
      unwrap(await table.upsert(values(changes, "water").map((v) => waterToRow(v, userId))).select("id"));
      return;
    case "measurement":
      unwrap(await table.upsert(values(changes, "measurement").map((v) => measurementToRow(v, userId))).select("id"));
      return;
    case "shopping":
      unwrap(await table.upsert(values(changes, "shopping").map((v) => shoppingToRow(v, householdId))).select("id"));
      return;
  }
}

/**
 * Saves the changes, several rows per request where possible. Repeating it is safe.
 * Changes of tables the database does not have yet stay in the outbox.
 * Returns how many rows the database refused, and those it will never take; other failures are thrown.
 */
export async function sendChanges(
  saver: Saver,
  pending: PendingChange[],
  onSaved: (changes: PendingChange[]) => void,
): Promise<{ rejected: number; refusals: Refusal[] }> {
  const rank = (c: PendingChange) => (c.op === "delete" ? ORDER.length : ORDER.indexOf(c.kind));
  const outbox = pending
    .filter((c) => saver.extended || !EXTENDED_KINDS.includes(c.kind))
    .filter((c) => saver.tracked || !TRACKED_KINDS.includes(c.kind))
    .sort((a, b) => rank(a) - rank(b));
  let rejected = 0;
  const refusals: Refusal[] = [];
  for (let i = 0; i < outbox.length;) {
    let end = i + 1;
    while (
      end < outbox.length &&
      end - i < BATCH &&
      outbox[end].kind === outbox[i].kind &&
      outbox[end].op === outbox[i].op
    )
      end++;
    const batch = outbox.slice(i, end);
    i = end;
    try {
      await send(saver, batch);
      onSaved(batch);
    } catch (e) {
      if (!(e instanceof RemoteError) || !e.isRowRejected) throw e;
      // One bad row fails the whole request: find it.
      for (const change of batch) {
        try {
          await send(saver, [change]);
          onSaved([change]);
        } catch (single) {
          if (!(single instanceof RemoteError) || !single.isRowRejected) throw single;
          console.error("The database refused a change:", single.message);
          reportError("sync", single, `${change.op} ${change.kind} refused`);
          rejected++;
          if (single.isFinal) refusals.push({ changeId: change.changeId, isLink: single.isLink });
        }
      }
    }
  }
  return { rejected, refusals };
}
