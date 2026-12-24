import type { Macros } from "@/lib/nutrition";
import type { Activity, Profile, Sex, WeightGoal } from "./types";

// Resting energy: Mifflin – St Jeor (1990). The rest are common starting points, which is why
// the result is only a suggestion and every number can be edited.

const ACTIVITY_FACTOR: Record<Activity, number> = {
  sedentary: 1.2,
  light: 1.375,
  moderate: 1.55,
  active: 1.725,
  very_active: 1.9,
};
export const GOAL_FACTOR: Record<WeightGoal, number> = { lose: 0.85, maintain: 1, gain: 1.1 };
const PROTEIN_PER_KG: Record<WeightGoal, number> = { lose: 1.8, maintain: 1.6, gain: 1.8 };
const MAX_PROTEIN_SHARE = 0.35;
const FAT_SHARE = 0.3; // of the calories; EFSA: 20–35%
/** Nobody should be sent below this by a formula. */
export const MIN_KCAL: Record<Sex, number> = { female: 1200, male: 1500 };
/** The formula is for adults. */
export const MIN_AGE = 18;

export type Body = Pick<Profile, "sex" | "birthDate" | "heightCm" | "weightKg" | "activity" | "goal">;

export function ageOn(birthDate: string, today: string): number {
  const [y, m, d] = birthDate.split("-").map(Number);
  const [ty, tm, td] = today.split("-").map(Number);
  return ty - y - (tm < m || (tm === m && td < d) ? 1 : 0);
}

const roundTo = (value: number, step: number) => Math.round(value / step) * step;

/** null = something is not filled in, or the person is too young for the formula. */
export function calculateNorm(body: Body, today: string): Macros | null {
  const { sex, birthDate, heightCm, weightKg, activity, goal } = body;
  if (!sex || !birthDate || !heightCm || !weightKg || !activity || !goal) return null;
  const age = ageOn(birthDate, today);
  if (age < MIN_AGE || age > 120) return null;

  const resting = 10 * weightKg + 6.25 * heightCm - 5 * age + (sex === "male" ? 5 : -161);
  const kcal = Math.max(roundTo(resting * ACTIVITY_FACTOR[activity] * GOAL_FACTOR[goal], 10), MIN_KCAL[sex]);
  const protein = roundTo(Math.min(PROTEIN_PER_KG[goal] * weightKg, (kcal * MAX_PROTEIN_SHARE) / 4), 5);
  const fat = roundTo((kcal * FAT_SHARE) / 9, 5);
  const carbs = roundTo((kcal - protein * 4 - fat * 9) / 4, 5);
  return { kcal, protein, fat, carbs };
}
