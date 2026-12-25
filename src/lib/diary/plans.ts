import type { Change } from "@/lib/store/data";
import { getData } from "@/lib/store/store";
import type { DiaryEntry } from "./types";

// A plan does not know which entry was made of it, so the entry is recognized by what it has.

type Eaten = { date: string; name: string; grams: number | null; foodId: string | null; recipeId: string | null };

const sameGrams = (e: DiaryEntry, plan: Eaten) => Math.abs((e.grams ?? 0) - (plan.grams ?? 0)) < 0.01;

function isMadeOf(e: DiaryEntry, plan: Eaten): boolean {
  if (e.date !== plan.date) return false;
  if (e.recipeId || e.foodId) {
    const same = (e.recipeId ?? null) === plan.recipeId && (e.foodId ?? null) === plan.foodId;
    return same && sameGrams(e, plan);
  }
  // Only a name: the plan was a text, or its food or recipe has been deleted since.
  return e.note === plan.name && (e.grams === undefined || sameGrams(e, plan));
}

/** Eaten plans whose entries are being deleted: they wait to be eaten again. */
export function reopenPlans(entryIds: string[]): Change[] {
  const { entries, planned, plan } = getData();
  const ids = new Set(entryIds);
  const deleted = entries.filter((e) => ids.has(e.id));
  const kept = entries.filter((e) => !ids.has(e.id));

  function reopened<T extends Eaten>(plans: T[], fits: (e: DiaryEntry, plan: T) => boolean): T[] {
    const eaten = plans.filter((p) => deleted.some((e) => fits(e, p)));
    // The same dish may have been eaten twice: what is still in the diary keeps its plans.
    const left = [...kept];
    const open = eaten.filter((p) => {
      const i = left.findIndex((e) => fits(e, p));
      if (i >= 0) left.splice(i, 1);
      return i < 0;
    });
    const gone = [...deleted];
    return open.filter((p) => {
      const i = gone.findIndex((e) => fits(e, p));
      if (i >= 0) gone.splice(i, 1);
      return i >= 0;
    });
  }

  return [
    ...reopened(
      planned.filter((p) => p.eaten),
      (e, p) => e.mealId === p.mealId && isMadeOf(e, p),
    ).map((p): Change => ({ kind: "planned", op: "put", value: { ...p, eaten: false } })),
    ...reopened(
      plan.filter((p) => p.eaten),
      isMadeOf,
    ).map(({ id }): Change => ({ kind: "planItem", op: "put", value: { id, eaten: false } })),
  ];
}

/** The entries are back, so are the marks. */
export const closePlans = (reopened: Change[]): Change[] =>
  reopened.map((c) => {
    if (c.op === "put" && c.kind === "planned") return { ...c, value: { ...c.value, eaten: true } };
    if (c.op === "put" && c.kind === "planItem") return { ...c, value: { ...c.value, eaten: true } };
    return c;
  });
