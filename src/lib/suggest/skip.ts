"use client";

import { createStore } from "@/lib/browser-store";

type Choices = Record<string, boolean>;

const EMPTY: Choices = {};
const store = createStore<Choices>("pomona:suggest:v1", (saved) => (saved as Choices | null) ?? EMPTY, EMPTY);

const choose = (foodId: string, use: boolean) => store.set({ ...store.get(), [foodId]: use });

/** Foods the user switched on or off in the suggestions of this browser. */
export const useSuggestChoices = (): [Choices, typeof choose] => [store.use(), choose];
