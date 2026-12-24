import type { Profile } from "@/lib/profile/types";

/**
 * EFSA: 2.5 l of water a day for men and 2.0 l for women, of which food gives about a fifth. See README.
 * The goal is for drinks alone.
 */
export function waterGoal({ waterGoalMl, sex }: Pick<Profile, "waterGoalMl" | "sex">): number {
  return waterGoalMl ?? (sex === "female" ? 1600 : 2000);
}

export const MIN_GOAL_ML = 500;
export const MAX_GOAL_ML = 10_000;
