import { newId } from "@/lib/ids";
import { MEALS, type Macros } from "@/lib/nutrition";
import type { DiaryEntry, MealSlot } from "@/lib/diary/types";
import type { Food } from "@/lib/foods/types";

/** What lives in the database, as the app sees it. Meals are kept sorted by position. */
export type Snapshot = {
  meals: MealSlot[];
  entries: DiaryEntry[];
  foods: Food[];
  /** Daily targets from the profile, null = not set. */
  targets: Macros | null;
};

export type Change =
  | { kind: "meal"; op: "put"; value: MealSlot }
  | { kind: "meal"; op: "delete"; id: string }
  | { kind: "food"; op: "put"; value: Food }
  | { kind: "entry"; op: "put"; value: DiaryEntry }
  | { kind: "entry"; op: "delete"; id: string };

/** A change made in the browser that the database has not confirmed yet. */
export type PendingChange = Change & { changeId: string };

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
    meals: MEALS.map((key, position) => ({ id: newId(), key, name: null, position })),
    entries: [],
    foods: [],
    targets: null,
    outbox: [],
  };
}

export function changedId(change: Change): string {
  return change.op === "put" ? change.value.id : change.id;
}

function put<T extends { id: string }>(items: T[], value: T): T[] {
  return items.some((i) => i.id === value.id) ? items.map((i) => (i.id === value.id ? value : i)) : [...items, value];
}

export function applyChange<T extends Snapshot>(data: T, change: Change): T {
  if (change.kind === "food") return { ...data, foods: put(data.foods, change.value) };
  if (change.kind === "entry") {
    return {
      ...data,
      entries:
        change.op === "put" ? put(data.entries, change.value) : data.entries.filter((e) => e.id !== change.id),
    };
  }
  if (change.op === "put") {
    return { ...data, meals: put(data.meals, change.value).sort((a, b) => a.position - b.position) };
  }
  // The database deletes the entries of a deleted meal too.
  return {
    ...data,
    meals: data.meals.filter((m) => m.id !== change.id),
    entries: data.entries.filter((e) => e.mealId !== change.id),
  };
}

/** Queues a change. Only the last change of a row matters, so an older one of the same row is replaced. */
export function enqueue(outbox: PendingChange[], change: Change): PendingChange[] {
  const pending: PendingChange = { ...change, changeId: newId() };
  const id = changedId(change);
  const index = outbox.findIndex((c) => changedId(c) === id);
  if (change.op === "put") {
    // Keep the place in the queue: later changes may refer to this row.
    return index >= 0 ? outbox.map((c, i) => (i === index ? pending : c)) : [...outbox, pending];
  }
  const rest = outbox.filter(
    (c) =>
      changedId(c) !== id &&
      !(change.kind === "meal" && c.kind === "entry" && c.op === "put" && c.value.mealId === change.id),
  );
  return [...rest, pending];
}

/** Fresh database state with the not yet saved changes on top. */
export function rebase(server: Snapshot, ownerId: string, outbox: PendingChange[]): AppData {
  const base: AppData = { ...server, version: 2, ownerId, outbox: [] };
  return outbox.reduce((data, change) => {
    // The meal was deleted on another device, and its entries went with it.
    if (change.kind === "entry" && change.op === "put" && !data.meals.some((m) => m.id === change.value.mealId)) {
      return data;
    }
    return { ...applyChange(data, change), outbox: [...data.outbox, change] };
  }, base);
}
