"use client";

import { newId } from "@/lib/ids";
import { PROFILE_ID } from "@/lib/store/data";
import { change, getData } from "@/lib/store/store";
import { measurementId } from "./measurements";
import { BODY_PARTS, type BodyPart, type Measurement } from "./types";

export const waterActions = {
  drink(date: string, ml: number): void {
    change({ kind: "water", op: "put", value: { id: newId(), date, ml, createdAt: new Date().toISOString() } });
  },

  /** Takes back the last one of the day. */
  undo(date: string): void {
    const last = getData()
      .water.filter((w) => w.date === date)
      .reduce<{ id: string; createdAt: string } | null>(
        (a, b) => (a && Date.parse(a.createdAt) > Date.parse(b.createdAt) ? a : b),
        null,
      );
    if (last) change({ kind: "water", op: "delete", id: last.id });
  },

  /** null = the usual goal. */
  setGoal(waterGoalMl: number | null): void {
    change({ kind: "profile", op: "put", value: { id: PROFILE_ID, patch: { waterGoalMl } } });
  },
};

export const measurementActions = {
  /** What was measured earlier on the same day stays, unless it was measured again. */
  save(date: string, values: Partial<Record<BodyPart, number>>): void {
    const { ownerId, measurements } = getData();
    const old = measurements.find((m) => m.date === date);
    const cm = Object.fromEntries(BODY_PARTS.map((p) => [p, values[p] ?? old?.[p] ?? null])) as Record<
      BodyPart,
      number | null
    >;
    const value: Measurement = {
      ...cm,
      id: old?.id ?? measurementId(ownerId, date),
      date,
      createdAt: old?.createdAt ?? new Date().toISOString(),
    };
    change({ kind: "measurement", op: "put", value });
  },

  delete(id: string): void {
    change({ kind: "measurement", op: "delete", id });
  },
};
