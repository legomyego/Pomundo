"use client";

import { useCallback, useState } from "react";

// What a meal is made of: a side, a main protein, vegetables and extras such as cheese or milk.

export const PARTS = ["carb", "protein", "vegetable", "extra"] as const;
export type Part = (typeof PARTS)[number];
export const RULES = ["always", "maybe", "never"] as const;
export type Rule = (typeof RULES)[number];
export type MealShape = Record<Part, Rule>;

export const DEFAULT_SHAPE: MealShape = { carb: "always", protein: "always", vegetable: "maybe", extra: "maybe" };

const STORAGE_KEY = "pomona:meal-shape:v1";

function read(): MealShape {
  try {
    const saved = JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? "{}") as Partial<MealShape> | null;
    const known = PARTS.filter((p) => RULES.includes(saved?.[p] as Rule)).map((p) => [p, saved![p]]);
    return { ...DEFAULT_SHAPE, ...(Object.fromEntries(known) as Partial<MealShape>) };
  } catch {
    return DEFAULT_SHAPE;
  }
}

/** The make-up of a meal chosen in this browser. */
export function useMealShape(): [MealShape, (part: Part, rule: Rule) => void] {
  const [shape, setShape] = useState(read);
  const setRule = useCallback((part: Part, rule: Rule) => {
    setShape((current) => {
      const next = { ...current, [part]: rule };
      try {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      } catch {
        // Storage is full or blocked: the choice lasts until the page is closed.
      }
      return next;
    });
  }, []);
  return [shape, setRule];
}
