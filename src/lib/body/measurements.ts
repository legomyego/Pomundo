import { stableId } from "@/lib/ids";
import { BODY_PARTS, type BodyPart, type Measurement } from "./types";

/** One row per day, even when two devices write it down without a connection. */
export const measurementId = (userId: string | null, date: string) => stableId(`body|${userId ?? ""}|${date}`);

export type Progress = {
  part: BodyPart;
  last: { date: string; cm: number };
  /** The first time it was measured, null = only once so far. */
  first: { date: string; cm: number } | null;
};

/** How every measured part changed since the first time. */
export function progress(measurements: Measurement[]): Progress[] {
  const sorted = [...measurements].sort((a, b) => a.date.localeCompare(b.date));
  return BODY_PARTS.flatMap((part) => {
    const points = sorted.flatMap((m) => (m[part] === null ? [] : [{ date: m.date, cm: m[part] }]));
    const last = points.at(-1);
    return last ? [{ part, last, first: points.length > 1 ? points[0] : null }] : [];
  });
}
