"use client";

import { createStore } from "@/lib/browser-store";

// What a meal is made of: a side, a main protein, vegetables and extras such as cheese or milk.

export const PARTS = ["carb", "protein", "vegetable", "extra"] as const;
export type Part = (typeof PARTS)[number];
export const RULES = ["always", "maybe", "never"] as const;
export type Rule = (typeof RULES)[number];
export type MealShape = Record<Part, Rule>;

export const DEFAULT_SHAPE: MealShape = { carb: "always", protein: "always", vegetable: "maybe", extra: "maybe" };

const store = createStore<MealShape>(
  "pomona:meal-shape:v1",
  (json) => {
    const saved = json as Partial<MealShape> | null;
    const known = PARTS.filter((p) => RULES.includes(saved?.[p] as Rule)).map((p) => [p, saved![p]]);
    return { ...DEFAULT_SHAPE, ...(Object.fromEntries(known) as Partial<MealShape>) };
  },
  DEFAULT_SHAPE,
);

const setRule = (part: Part, rule: Rule) => store.set({ ...store.get(), [part]: rule });

/** The make-up of a meal chosen in this browser. */
export const useMealShape = (): [MealShape, typeof setRule] => [store.use(), setRule];
