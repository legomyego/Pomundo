import type { SupabaseClient } from "@supabase/supabase-js";
import { reportError } from "@/lib/problems/report";
import type { Recipe } from "@/lib/recipes/types";
import { changedId, EXTENDED_KINDS, TRACKED_KINDS, type ChangeKind, type PendingChange, type Refusal } from "./data";
import { RemoteError, TABLES, unwrap } from "./database";
import * as rows from "./rows";

// Saving what was changed in the browser.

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

const BATCH = 200;

type Saver = { db: SupabaseClient; userId: string; householdId: string | null; extended: boolean; tracked: boolean };

type Put<K extends ChangeKind> = Extract<PendingChange, { op: "put"; kind: K }>;
const values = <K extends ChangeKind>(changes: PendingChange[], kind: K): Put<K>["value"][] =>
  changes.flatMap((c) => (c.op === "put" && c.kind === kind ? [c.value] : [])) as Put<K>["value"][];

async function saveRecipes(db: SupabaseClient, userId: string, recipes: Recipe[]): Promise<void> {
  unwrap(
    await db
      .from(TABLES.recipe)
      .upsert(recipes.map((r) => rows.recipeToRow(r, userId)))
      .select("id"),
  );
  const items = recipes.flatMap(rows.recipeItemsToRows);
  if (items.length > 0) unwrap(await db.from("recipe_items").upsert(items).select("id"));
  // Ingredients keep their places, so what is left after the last one was removed.
  for (const r of recipes) {
    unwrap(await db.from("recipe_items").delete().eq("recipe_id", r.id).gte("position", r.items.length).select("id"));
  }
}

/** Kinds that are saved row by row as they are. The others have rules of their own in send(). */
const TO_ROW: {
  [K in Exclude<ChangeKind, "recipe" | "profile" | "planItem">]: (v: Put<K>["value"], s: Saver) => object;
} = {
  meal: (v, s) => rows.mealToRow(v, s.userId),
  food: (v, s) => rows.foodToRow(v, s.userId),
  entry: (v, s) => rows.entryToRow(v, s.userId),
  pantryItem: (v, s) => rows.pantryItemToRow(v, s.householdId, s.extended),
  move: (v, s) => rows.moveToRow(v, s.userId),
  shopping: (v, s) => rows.shoppingToRow(v, s.householdId),
  reservation: (v, s) => rows.reservationToRow(v, s.userId),
  weight: (v, s) => rows.weightToRow(v, s.userId),
  template: (v, s) => rows.templateToRow(v, s.userId),
  planned: (v, s) => rows.plannedToRow(v, s.userId),
  water: (v, s) => rows.waterToRow(v, s.userId),
  measurement: (v, s) => rows.measurementToRow(v, s.userId),
};

/** The changes are of one kind and one sort. */
async function send(saver: Saver, changes: PendingChange[]): Promise<void> {
  const { db, userId } = saver;
  const { kind, op } = changes[0];
  const table = db.from(TABLES[kind]);
  if (op === "delete") {
    unwrap(await table.delete().in("id", changes.map(changedId)).select("id"));
    return;
  }
  switch (kind) {
    case "planItem":
      for (const eaten of [true, false]) {
        const ids = values(changes, "planItem").flatMap((v) => (v.eaten === eaten ? [v.id] : []));
        if (ids.length > 0) unwrap({ ...(await db.rpc("mark_plan_items", { p_ids: ids, p_eaten: eaten })), data: ids });
      }
      return;
    case "recipe":
      return saveRecipes(db, userId, values(changes, "recipe"));
    case "profile":
      for (const { patch } of values(changes, "profile")) {
        const row = rows.profileToRow(patch, saver.tracked);
        if (Object.keys(row).length === 0) continue;
        unwrap(await table.update(row).eq("user_id", userId).select("user_id"));
      }
      return;
    default: {
      const toRow = TO_ROW[kind] as (value: unknown, saver: Saver) => object;
      const saved = values(changes, kind).map((v) => toRow(v, saver));
      // A move that is already there was counted: it must not be added again, and cannot be edited.
      unwrap(await table.upsert(saved, { ignoreDuplicates: kind === "move" }).select("id"));
    }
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
