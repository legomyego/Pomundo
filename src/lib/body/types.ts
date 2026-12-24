/** Some water that was drunk. */
export type WaterEntry = {
  id: string;
  date: string; // YYYY-MM-DD, local
  ml: number;
  createdAt: string; // ISO
};

/** In the order they are shown. Columns of `body_measurements`. */
export const BODY_PARTS = ["waist", "chest", "hips", "thigh", "arm"] as const;
export type BodyPart = (typeof BODY_PARTS)[number];

/** Centimetres. There is at most one row a day; null = not measured. */
export type Measurement = Record<BodyPart, number | null> & {
  id: string;
  date: string; // YYYY-MM-DD, local
  createdAt: string; // ISO
};
