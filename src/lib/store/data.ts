import { newId } from "@/lib/ids";
import { DEFAULT_MEALS } from "@/lib/nutrition";
import type { Measurement, WaterEntry } from "@/lib/body/types";
import type { DiaryEntry, MealSlot } from "@/lib/diary/types";
import type { Food } from "@/lib/foods/types";
import type { Person, Reservation } from "@/lib/household/types";
import type { PantryItem, PantryMove } from "@/lib/pantry/types";
import { EMPTY_PROFILE, type Profile, type ProfilePatch } from "@/lib/profile/types";
import type { PlannedMeal } from "@/lib/planner/types";
import type { Recipe } from "@/lib/recipes/types";
import type { ShoppingItem } from "@/lib/shopping/types";
import type { MealTemplate } from "@/lib/templates/types";
import type { PlanItem } from "@/lib/trainer/types";
import type { WeightEntry } from "@/lib/weight/types";
import { round2 } from "@/lib/numbers";

/** What lives in the database, as the app sees it. Meals are kept sorted by position. */
export type Snapshot = {
  meals: MealSlot[];
  entries: DiaryEntry[];
  foods: Food[];
  recipes: Recipe[];
  profile: Profile;
  pantry: PantryItem[];
  /** The latest moves, not the whole history. */
  moves: PantryMove[];
  shopping: ShoppingItem[];
  /** Foods of other people met in the shared stock or in a trainer's plan. They cannot be edited. */
  usedFoods: Food[];
  /** Who shares the stock, the user included. null = signed out, or the database has no families yet. */
  people: Person[] | null;
  reservations: Reservation[];
  /** What a trainer planned for the user, from a week ago on, and the trainer's dishes in it. */
  plan: PlanItem[];
  planRecipes: Recipe[];
  /** The database has the tables of the next three and the dates of the stock. null = not known yet. */
  extended: boolean | null;
  weights: WeightEntry[];
  templates: MealTemplate[];
  /** What the user plans to eat, from two weeks ago on. */
  planned: PlannedMeal[];
  /** The same for the tables of the next two and the water goal. */
  tracked: boolean | null;
  /** Of the last weeks. */
  water: WaterEntry[];
  measurements: Measurement[];
};

/** Kinds that need the weight_templates_expiry_plan migration. Until it is run they wait in the browser. */
export const EXTENDED_KINDS: readonly ChangeKind[] = ["weight", "template", "planned"];

/** Kinds that need the water_measurements_diary_reminder migration. */
export const TRACKED_KINDS: readonly ChangeKind[] = ["water", "measurement"];

/** Whether the new sections can be used: everything works in the browser alone, but not with an older database. */
export const canExtend = (data: Pick<AppData, "ownerId" | "extended">) =>
  data.ownerId === null || data.extended === true;

/** The same for water and measurements. */
export const canTrack = (data: Pick<AppData, "ownerId" | "tracked">) => data.ownerId === null || data.tracked === true;

/** There is one profile, so its changes share one id. */
export const PROFILE_ID = "profile";

export type Change =
  | { kind: "meal"; op: "put"; value: MealSlot }
  | { kind: "food"; op: "put"; value: Food }
  | { kind: "recipe"; op: "put"; value: Recipe }
  | { kind: "entry"; op: "put"; value: DiaryEntry }
  | { kind: "profile"; op: "put"; value: { id: typeof PROFILE_ID; patch: ProfilePatch } }
  | { kind: "pantryItem"; op: "put"; value: PantryItem }
  | { kind: "move"; op: "put"; value: PantryMove }
  | { kind: "shopping"; op: "put"; value: ShoppingItem }
  | { kind: "reservation"; op: "put"; value: Reservation }
  | { kind: "planItem"; op: "put"; value: Pick<PlanItem, "id" | "eaten"> }
  | { kind: "weight"; op: "put"; value: WeightEntry }
  | { kind: "template"; op: "put"; value: MealTemplate }
  | { kind: "planned"; op: "put"; value: PlannedMeal }
  | { kind: "water"; op: "put"; value: WaterEntry }
  | { kind: "measurement"; op: "put"; value: Measurement }
  | { kind: DeletedKind; op: "delete"; id: string };

type DeletedKind =
  | "meal"
  | "recipe"
  | "entry"
  | "shopping"
  | "reservation"
  | "weight"
  | "template"
  | "planned"
  | "water"
  | "measurement";

export type ChangeKind = Change["kind"];

/** A change made in the browser that the database has not confirmed yet. */
export type PendingChange = Change & {
  changeId: string;
  /** How many times the database has refused it. */
  refused?: number;
};

export type AppData = Snapshot & {
  version: 2;
  /** Database user this data belongs to. null = never saved to the database. */
  ownerId: string | null;
  outbox: PendingChange[];
};

export function emptyData(): AppData {
  return {
    version: 2,
    ownerId: null,
    meals: DEFAULT_MEALS.map((key, position) => ({ id: newId(), key, name: null, position })),
    entries: [],
    foods: [],
    recipes: [],
    profile: EMPTY_PROFILE,
    pantry: [],
    moves: [],
    shopping: [],
    usedFoods: [],
    people: null,
    reservations: [],
    plan: [],
    planRecipes: [],
    extended: null,
    weights: [],
    templates: [],
    planned: [],
    tracked: null,
    water: [],
    measurements: [],
    outbox: [],
  };
}

export function changedId(change: Change): string {
  return change.op === "put" ? change.value.id : change.id;
}

function put<T extends { id: string }>(items: T[], value: T): T[] {
  return items.some((i) => i.id === value.id) ? items.map((i) => (i.id === value.id ? value : i)) : [...items, value];
}

const without = <T extends { id: string }>(items: T[], id: string) => items.filter((i) => i.id !== id);

function withoutRecipe(entry: DiaryEntry): DiaryEntry {
  const rest = { ...entry };
  delete rest.recipeId;
  return rest;
}

export function applyChange<T extends Snapshot>(data: T, change: Change): T {
  if (change.op === "delete") {
    switch (change.kind) {
      case "entry":
        return { ...data, entries: without(data.entries, change.id) };
      case "shopping":
        return { ...data, shopping: without(data.shopping, change.id) };
      case "reservation":
        return { ...data, reservations: without(data.reservations, change.id) };
      case "recipe":
        // The database keeps the diary entries of a deleted recipe too, with their КБЖУ.
        return {
          ...data,
          recipes: without(data.recipes, change.id),
          entries: data.entries.map((e) => (e.recipeId === change.id ? withoutRecipe(e) : e)),
          planned: data.planned.map((p) => (p.recipeId === change.id ? { ...p, recipeId: null } : p)),
        };
      case "meal":
        // The database deletes the entries and the plans of a deleted meal too.
        return {
          ...data,
          meals: without(data.meals, change.id),
          entries: data.entries.filter((e) => e.mealId !== change.id),
          planned: data.planned.filter((p) => p.mealId !== change.id),
        };
      case "weight":
        return { ...data, weights: without(data.weights, change.id) };
      case "template":
        return { ...data, templates: without(data.templates, change.id) };
      case "planned":
        return { ...data, planned: without(data.planned, change.id) };
      case "water":
        return { ...data, water: without(data.water, change.id) };
      case "measurement":
        return { ...data, measurements: without(data.measurements, change.id) };
    }
  }
  switch (change.kind) {
    case "meal":
      return { ...data, meals: put(data.meals, change.value).sort((a, b) => a.position - b.position) };
    case "food":
      return { ...data, foods: put(data.foods, change.value) };
    case "recipe":
      return { ...data, recipes: put(data.recipes, change.value) };
    case "entry":
      return { ...data, entries: put(data.entries, change.value) };
    case "shopping":
      return { ...data, shopping: put(data.shopping, change.value) };
    case "reservation":
      return { ...data, reservations: put(data.reservations, change.value) };
    case "weight":
      return { ...data, weights: put(data.weights, change.value) };
    case "template":
      return { ...data, templates: put(data.templates, change.value) };
    case "planned":
      return { ...data, planned: put(data.planned, change.value) };
    case "water":
      return { ...data, water: put(data.water, change.value) };
    case "measurement":
      return { ...data, measurements: put(data.measurements, change.value) };
    case "planItem": {
      const { id, eaten } = change.value;
      return { ...data, plan: data.plan.map((i) => (i.id === id ? { ...i, eaten } : i)) };
    }
    case "profile":
      return { ...data, profile: { ...data.profile, ...change.value.patch } };
    case "pantryItem": {
      // The amount comes only from moves.
      const gramsLeft = data.pantry.find((i) => i.id === change.value.id)?.gramsLeft ?? 0;
      return { ...data, pantry: put(data.pantry, { ...change.value, gramsLeft }) };
    }
    case "move": {
      const move = change.value;
      if (data.moves.some((m) => m.id === move.id)) return data; // Already counted.
      return {
        ...data,
        moves: [...data.moves, move],
        // The same rule as apply_pantry_move() in the database.
        pantry: data.pantry.map((i) =>
          i.id === move.itemId ? { ...i, gramsLeft: Math.max(round2(i.gramsLeft + move.deltaGrams), 0) } : i,
        ),
      };
    }
  }
}

/** Queues a change. Only the last change of a row matters, so an older one of the same row is replaced. */
export function enqueue(outbox: PendingChange[], change: Change): PendingChange[] {
  const id = changedId(change);
  const index = outbox.findIndex((c) => changedId(c) === id);
  if (change.op === "put") {
    const older = outbox[index];
    const merged: Change =
      change.kind === "profile" && older?.op === "put" && older.kind === "profile"
        ? { ...change, value: { id: PROFILE_ID, patch: { ...older.value.patch, ...change.value.patch } } }
        : change;
    const pending: PendingChange = { ...merged, changeId: newId() };
    return index >= 0 ? outbox.map((c, i) => (i === index ? pending : c)) : [...outbox, pending];
  }
  const rest = outbox.flatMap((c): PendingChange[] => {
    if (changedId(c) === id) return [];
    if (c.kind === "entry" && c.op === "put") {
      if (change.kind === "meal" && c.value.mealId === id) return [];
      if (change.kind === "recipe" && c.value.recipeId === id) return [{ ...c, value: withoutRecipe(c.value) }];
    }
    if (c.kind === "planned" && c.op === "put") {
      if (change.kind === "meal" && c.value.mealId === id) return [];
      if (change.kind === "recipe" && c.value.recipeId === id) return [{ ...c, value: { ...c.value, recipeId: null } }];
    }
    return [c];
  });
  return [...rest, { ...change, changeId: newId() }];
}

const MAX_REFUSALS = 3;

/** A diary entry or a plan without its food and recipe, the КБЖУ stay. null = there is nothing to take off. */
function withoutLinks(change: PendingChange): PendingChange | null {
  if (change.op !== "put") return null;
  if (change.kind === "entry" && (change.value.foodId || change.value.recipeId)) {
    const value = withoutRecipe(change.value);
    delete value.foodId;
    return { ...change, value };
  }
  if (change.kind === "planned" && (change.value.foodId || change.value.recipeId)) {
    return { ...change, value: { ...change.value, foodId: null, recipeId: null } };
  }
  return null;
}

/** `isLink` = the row refers to something the database does not have, such as a food deleted with its owner. */
export type Refusal = { changeId: string; isLink: boolean };

/**
 * The outbox after the database has refused some changes for good. An entry that points to nothing loses the link;
 * anything else is tried again and then dropped, or it would hold up everything that waits for an empty outbox.
 */
export function afterRefusals(
  outbox: PendingChange[],
  refusals: Refusal[],
): { outbox: PendingChange[]; repaired: boolean; dropped: PendingChange[] } {
  const byId = new Map(refusals.map((r) => [r.changeId, r]));
  let repaired = false;
  const dropped: PendingChange[] = [];
  const rest = outbox.flatMap((change): PendingChange[] => {
    const refusal = byId.get(change.changeId);
    if (!refusal) return [change];
    const plain = refusal.isLink ? withoutLinks(change) : null;
    if (plain) {
      repaired = true;
      return [plain];
    }
    const refused = (change.refused ?? 0) + 1;
    if (refused < MAX_REFUSALS) return [{ ...change, refused }];
    dropped.push(change);
    return [];
  });
  return { outbox: rest, repaired, dropped };
}

/** Moves of entries that no longer exist: the database would refuse a link to nothing. */
export function unlinkMoves(outbox: PendingChange[], entries: DiaryEntry[]): PendingChange[] {
  if (!outbox.some((c) => c.kind === "move" && c.op === "put" && c.value.diaryEntryId)) return outbox;
  const ids = new Set(entries.map((e) => e.id));
  return outbox.map((c) =>
    c.kind === "move" && c.op === "put" && c.value.diaryEntryId && !ids.has(c.value.diaryEntryId)
      ? { ...c, value: { ...c.value, diaryEntryId: null } }
      : c,
  );
}

/** Fresh database state with the not yet saved changes on top. */
export function rebase(server: Snapshot, ownerId: string, outbox: PendingChange[]): AppData {
  const base: AppData = { ...server, version: 2, ownerId, outbox: [] };
  const data = outbox.reduce((data, change) => {
    // The meal was deleted on another device, and its entries went with it.
    if (
      (change.kind === "entry" || change.kind === "planned") &&
      change.op === "put" &&
      !data.meals.some((m) => m.id === change.value.mealId)
    ) {
      return data;
    }
    // The recipe was deleted: the database would refuse a link to nothing.
    if (change.op === "put" && (change.kind === "entry" || change.kind === "planned") && change.value.recipeId) {
      const { recipeId } = change.value;
      if (![...data.recipes, ...data.planRecipes].some((r) => r.id === recipeId)) {
        const pending: PendingChange =
          change.kind === "entry"
            ? { ...change, value: withoutRecipe(change.value) }
            : { ...change, value: { ...change.value, recipeId: null } };
        return { ...applyChange(data, pending), outbox: [...data.outbox, pending] };
      }
    }
    // The stock item is gone: it became a part of another one when the user joined a family.
    if (
      (change.kind === "move" || change.kind === "reservation") &&
      change.op === "put" &&
      !data.pantry.some((i) => i.id === change.value.itemId)
    ) {
      return data;
    }
    return { ...applyChange(data, change), outbox: [...data.outbox, change] };
  }, base);
  return { ...data, outbox: unlinkMoves(data.outbox, data.entries) };
}
