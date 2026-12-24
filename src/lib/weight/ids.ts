import { stableId } from "@/lib/ids";

/** One row per day, even when two devices write it down without a connection. */
export function weightId(userId: string | null, date: string): string {
  return stableId(`weight|${userId ?? ""}|${date}`);
}
