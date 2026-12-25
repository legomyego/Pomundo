"use client";

import { newId } from "@/lib/ids";
import { change, getData } from "@/lib/store/store";
import type { Recipe, RecipeInput } from "./types";

export const recipeActions = {
  /** Diary entries keep the КБЖУ they were written with. */
  save(input: RecipeInput, id: string | null): Recipe {
    const existing = id ? getData().recipes.find((r) => r.id === id) : undefined;
    const recipe: Recipe = {
      ...input,
      id: existing?.id ?? newId(),
      createdAt: existing?.createdAt ?? new Date().toISOString(),
    };
    change({ kind: "recipe", op: "put", value: recipe });
    return recipe;
  },

  delete(id: string): void {
    change({ kind: "recipe", op: "delete", id });
  },
};
