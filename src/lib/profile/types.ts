import type { Locale } from "@/i18n/locales";
import type { Macros } from "@/lib/nutrition";

export const SEXES = ["male", "female"] as const;
export const ACTIVITIES = ["sedentary", "light", "moderate", "active", "very_active"] as const;
export const WEIGHT_GOALS = ["lose", "maintain", "gain"] as const;

export type Sex = (typeof SEXES)[number];
export type Activity = (typeof ACTIVITIES)[number];
export type WeightGoal = (typeof WEIGHT_GOALS)[number];

/** The user's own row of `profiles`. null = not filled in. */
export type Profile = {
  displayName: string | null;
  sex: Sex | null;
  birthDate: string | null; // YYYY-MM-DD
  heightCm: number | null;
  weightKg: number | null;
  activity: Activity | null;
  goal: WeightGoal | null;
  /** Daily targets. */
  targets: Macros | null;
  /** Drinks a day, null = the usual amount. */
  waterGoalMl: number | null;
  /** Whose stock and shopping list are shown. null until the first sign-in. */
  householdId: string | null;
};

export const EMPTY_PROFILE: Profile = {
  displayName: null,
  sex: null,
  birthDate: null,
  heightCm: null,
  weightKg: null,
  activity: null,
  goal: null,
  targets: null,
  waterGoalMl: null,
  householdId: null,
};

/** Only the fields that change. The household is changed by the database alone. */
export type ProfilePatch = Partial<Omit<Profile, "householdId">> & {
  /** Language of the reminders. The app itself takes it from a cookie. */
  locale?: Locale;
};
