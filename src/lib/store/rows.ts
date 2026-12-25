import type { Measurement, WaterEntry } from "@/lib/body/types";
import type { DiaryEntry, MealSlot } from "@/lib/diary/types";
import type { Food } from "@/lib/foods/types";
import { stableId } from "@/lib/ids";
import type { Person, Reservation } from "@/lib/household/types";
import type { PantryItem, PantryMove } from "@/lib/pantry/types";
import type { PlannedMeal } from "@/lib/planner/types";
import type { Profile, ProfilePatch } from "@/lib/profile/types";
import type { Recipe } from "@/lib/recipes/types";
import type { ShoppingItem } from "@/lib/shopping/types";
import type { MealTemplate } from "@/lib/templates/types";
import type { WeightEntry } from "@/lib/weight/types";
import type { PlanItem } from "@/lib/trainer/types";
import { databaseMealName } from "./import";

// How a row of the database becomes what the app works with, and back.

export function mealToRow(m: MealSlot, userId: string) {
  return { id: m.id, user_id: userId, name: databaseMealName(m), position: m.position };
}

export function foodToRow(f: Food, userId: string) {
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

export function entryToRow(e: DiaryEntry, userId: string) {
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

export function recipeToRow(r: Recipe, userId: string) {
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

export function recipeItemsToRows(r: Recipe) {
  return r.items.map((item, position) => ({
    id: stableId(`recipe|${r.id}|${position}`),
    recipe_id: r.id,
    food_id: item.foodId,
    grams: item.grams,
    position,
  }));
}

/** Only what the change has: the rest of the profile may be newer in the database. */
export function profileToRow({ targets, ...p }: ProfilePatch, tracked: boolean) {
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
export function pantryItemToRow(i: PantryItem, householdId: string | null, extended: boolean) {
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

export function moveToRow(m: PantryMove, userId: string) {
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

export function shoppingToRow(s: ShoppingItem, householdId: string | null) {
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
export function reservationToRow(r: Reservation, userId: string) {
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

export function weightToRow(w: WeightEntry, userId: string) {
  return { id: w.id, user_id: userId, entry_date: w.date, kg: w.kg, created_at: w.createdAt };
}

export function templateToRow(t: MealTemplate, userId: string) {
  return { id: t.id, user_id: userId, kind: t.kind, name: t.name, items: t.items, created_at: t.createdAt };
}

export function plannedToRow(p: PlannedMeal, userId: string) {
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

export function waterToRow(w: WaterEntry, userId: string) {
  return { id: w.id, user_id: userId, entry_date: w.date, ml: w.ml, created_at: w.createdAt };
}

export function measurementToRow({ id, date, createdAt, waist, chest, hips, thigh, arm }: Measurement, userId: string) {
  return { id, user_id: userId, entry_date: date, waist, chest, hips, thigh, arm, created_at: createdAt };
}

export type WaterRow = Omit<ReturnType<typeof waterToRow>, "user_id">;
export type MeasurementRow = Omit<ReturnType<typeof measurementToRow>, "user_id">;
export type WeightRow = Omit<ReturnType<typeof weightToRow>, "user_id">;
export type TemplateRow = Omit<ReturnType<typeof templateToRow>, "user_id">;
export type PlannedRow = Omit<ReturnType<typeof plannedToRow>, "user_id">;
export type RecipeRow = Omit<ReturnType<typeof recipeToRow>, "owner_id"> & {
  recipe_items: { food_id: string; grams: number; position: number }[];
};
export type PantryItemRow = Omit<ReturnType<typeof pantryItemToRow>, "household_id"> & { grams_left: number };
/** Without a user: that person has deleted the account. */
export type MoveRow = Omit<ReturnType<typeof moveToRow>, "user_id"> & { user_id: string | null };
export type ReservationRow = ReturnType<typeof reservationToRow>;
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
export type PlanRecipeRow = Omit<RecipeRow, "recipe_items"> & { items: { food_id: string; grams: number }[] };
export type PersonRow = { user_id: string; name: string | null; role: Person["role"] };
export type ShoppingRow = Omit<ReturnType<typeof shoppingToRow>, "household_id">;
export type ProfileRow = {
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
export type MealRow = Pick<ReturnType<typeof mealToRow>, "id" | "name" | "position">;
export type FoodRow = Omit<ReturnType<typeof foodToRow>, "owner_id" | "source"> & { source: string };
export type EntryRow = Omit<ReturnType<typeof entryToRow>, "user_id">;

export const MEAL_COLUMNS = "id, name, position";
export const FOOD_COLUMNS =
  "id, name, brand, barcode, state, kcal, protein, fat, carbs, fiber, sugar, salt, package_grams, piece_grams, source, source_ref, created_at";
export const ENTRY_COLUMNS =
  "id, entry_date, meal_slot_id, food_id, recipe_id, grams, state, kcal, protein, fat, carbs, note, from_pantry, source_text, created_at";

export const PROFILE_COLUMNS =
  "display_name, sex, birth_date, height_cm, weight_kg, activity, goal, kcal_target, protein_target_g, fat_target_g, carbs_target_g, default_household_id";
export const RECIPE_COLUMNS =
  "id, name, servings, total_grams, notes, created_at, recipe_items(food_id, grams, position)";
export const PANTRY_COLUMNS = "id, food_id, grams_left, package_grams, low_threshold_grams, created_at";
export const WATER_COLUMNS = "id, entry_date, ml, created_at";
export const MEASUREMENT_COLUMNS = "id, entry_date, waist, chest, hips, thigh, arm, created_at";
export const WEIGHT_COLUMNS = "id, entry_date, kg, created_at";
export const TEMPLATE_COLUMNS = "id, kind, name, items, created_at";
export const PLANNED_COLUMNS =
  "id, plan_date, meal_slot_id, name, food_id, recipe_id, grams, state, kcal, protein, fat, carbs, buy, eaten, created_at";
export const MOVE_COLUMNS = "id, pantry_item_id, user_id, delta_grams, reason, diary_entry_id, price_cents, created_at";
export const RESERVATION_COLUMNS = "id, pantry_item_id, user_id, grams, recipe_id, label, planned_for, created_at";
export const PLAN_COLUMNS =
  "id, plan_date, meal, name, food_id, recipe_id, grams, state, kcal, protein, fat, carbs, eaten, created_at";
export const SHOPPING_COLUMNS = "id, food_id, text, qty_grams, done, created_at";

/** Sources the app does not tell apart, such as "import", are shown as the user's own. */
function toSource(source: string): Food["source"] {
  return source === "off" || source === "usda" ? source : "user";
}

export function rowToFood(r: FoodRow): Food {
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

export function rowToEntry(r: EntryRow): DiaryEntry {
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

export function rowToRecipe(r: RecipeRow): Recipe {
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

export function rowToProfile(r: ProfileRow | undefined): Profile {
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

export function rowToMove(r: MoveRow): PantryMove {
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

export const rowToPantryItem = (r: PantryItemRow): PantryItem => ({
  id: r.id,
  foodId: r.food_id,
  gramsLeft: r.grams_left,
  packageGrams: r.package_grams,
  lowThresholdGrams: r.low_threshold_grams,
  ...(r.batches?.length && { batches: r.batches }),
  createdAt: r.created_at,
});

export const rowToShopping = (r: ShoppingRow): ShoppingItem => ({
  id: r.id,
  foodId: r.food_id,
  text: r.text,
  grams: r.qty_grams,
  done: r.done,
  createdAt: r.created_at,
});

export const rowToReservation = (r: ReservationRow): Reservation => ({
  id: r.id,
  itemId: r.pantry_item_id,
  userId: r.user_id,
  grams: r.grams,
  recipeId: r.recipe_id,
  label: r.label,
  plannedFor: r.planned_for,
  createdAt: r.created_at,
});

export const rowToPlanned = (r: PlannedRow): PlannedMeal => ({
  id: r.id,
  date: r.plan_date,
  mealId: r.meal_slot_id,
  name: r.name,
  foodId: r.food_id,
  recipeId: r.recipe_id,
  grams: r.grams,
  state: r.state,
  kcal: r.kcal,
  protein: r.protein,
  fat: r.fat,
  carbs: r.carbs,
  buy: r.buy,
  eaten: r.eaten,
  createdAt: r.created_at,
});
