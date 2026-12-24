/** A line of the shopping list: a food or free text. */
export type ShoppingItem = {
  id: string;
  foodId: string | null;
  text: string | null;
  grams: number | null;
  done: boolean;
  createdAt: string; // ISO
};
