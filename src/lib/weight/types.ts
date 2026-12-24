/** One weighing. There is at most one a day. */
export type WeightEntry = {
  id: string;
  date: string; // YYYY-MM-DD, local
  kg: number;
  createdAt: string; // ISO
};
