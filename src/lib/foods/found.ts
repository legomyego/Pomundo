import type { Macros } from "@/lib/nutrition";
import type { Food } from "./types";

/** A food found on the internet, per 100 g. */
export type FoundFood = Macros &
  Pick<Food, "fiber" | "sugar" | "salt"> & {
    id: string;
    /** In the language of the user when the AI could translate it. */
    name: string;
    /** As the database calls it. */
    original: string;
  };

export type FoundFoods =
  /** translated = the AI put the query into English. Without that only English names are found. */
  | { status: "done"; translated: boolean; foods: FoundFood[] }
  /** The database did not answer or has had too many requests. */
  | { status: "busy" };

export const MAX_FOOD_NAME_CHARS = 120;
export const MAX_FOUND = 6;
