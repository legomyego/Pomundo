import type { ChangeKind } from "./data";

// The tables from supabase/migrations and how their answers are checked.

export const TABLES = {
  meal: "meal_slots",
  food: "foods",
  recipe: "recipes",
  entry: "diary_entries",
  profile: "profiles",
  pantryItem: "pantry_items",
  move: "pantry_moves",
  shopping: "shopping_list",
  reservation: "pantry_reservations",
  planItem: "plan_items",
  weight: "weight_entries",
  template: "meal_templates",
  planned: "planned_meals",
  water: "water_entries",
  measurement: "body_measurements",
} as const satisfies Record<ChangeKind, string>;

export class RemoteError extends Error {
  constructor(
    readonly status: number,
    message: string,
    /** Of Postgres or PostgREST. */
    readonly code?: string,
  ) {
    super(message);
  }
  /** The request did not get through, as opposed to being refused. */
  get isOffline(): boolean {
    return this.status === 0;
  }
  /** The database refused this very row; the others may still be fine. */
  get isRowRejected(): boolean {
    return this.status === 400 || this.status === 403 || this.status === 409;
  }
  /** The value itself is wrong or belongs to somebody else. A missing column or a right is not the fault of the row. */
  get isFinal(): boolean {
    return /^(22|23)/.test(this.code ?? "") || (this.code === "42501" && /row-level security/.test(this.message));
  }
  get isLink(): boolean {
    return this.code === "23503";
  }
}

export type Result<T> = { data: T; error: { code?: string; message: string } | null; status: number };

export function unwrap<T>({ data, error, status }: Result<T>): NonNullable<T> {
  if (error) throw new RemoteError(status, `${error.code ?? status}: ${error.message}`, error.code);
  return data as NonNullable<T>;
}
