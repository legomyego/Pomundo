"use client";

import { useMealName } from "@/components/diary/meal-name";
import { NativeSelect } from "@/components/ui/select";
import type { MealSlot } from "@/lib/diary/types";

type Props = Omit<React.ComponentProps<typeof NativeSelect>, "onChange" | "children"> & {
  meals: MealSlot[];
  onChange: (mealId: string) => void;
};

/** One of the meals of the user. */
export function MealSelect({ meals, onChange, ...props }: Props) {
  const mealName = useMealName();
  return (
    <NativeSelect {...props} onChange={(e) => onChange(e.target.value)}>
      {meals.map((m) => (
        <option key={m.id} value={m.id}>
          {mealName(m)}
        </option>
      ))}
    </NativeSelect>
  );
}
