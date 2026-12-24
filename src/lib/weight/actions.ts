"use client";

import { round2 } from "@/lib/numbers";
import { PROFILE_ID, type Change } from "@/lib/store/data";
import { change, getData } from "@/lib/store/store";
import { weightId } from "./ids";

/** The formula in the profile takes the latest weight. Targets do not change. */
function toProfile(kg: number | undefined): Change[] {
  const weightKg = kg === undefined ? null : Math.round(kg * 10) / 10;
  if (weightKg === null || weightKg === getData().profile.weightKg) return [];
  return [{ kind: "profile", op: "put", value: { id: PROFILE_ID, patch: { weightKg } } }];
}

export const weightActions = {
  /** Another weighing on the same day replaces the first one. */
  save(date: string, kg: number): void {
    const { ownerId, weights } = getData();
    const isLatest = weights.every((w) => w.date <= date);
    change(
      {
        kind: "weight",
        op: "put",
        value: { id: weightId(ownerId, date), date, kg: round2(kg), createdAt: new Date().toISOString() },
      },
      ...(isLatest ? toProfile(kg) : []),
    );
  },

  delete(id: string): void {
    const rest = getData().weights.filter((w) => w.id !== id);
    const latest = rest.reduce<(typeof rest)[number] | null>((a, b) => (a && a.date > b.date ? a : b), null);
    change({ kind: "weight", op: "delete", id }, ...toProfile(latest?.kg));
  },
};
