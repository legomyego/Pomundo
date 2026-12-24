"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Undo2 } from "lucide-react";
import { useMealName } from "@/components/diary/meal-name";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/select";
import { toDateKey } from "@/lib/dates";
import { addDish } from "@/lib/diary/add-dish";
import type { FoodIndex } from "@/lib/foods/all-foods";
import type { Food } from "@/lib/foods/types";
import { macrosForGrams } from "@/lib/nutrition";
import { undoCooking, untouchedCooking } from "@/lib/pantry/cook";
import type { PantryItem } from "@/lib/pantry/types";
import type { AppData } from "@/lib/store/data";

type Props = { item: PantryItem; food: Food; data: AppData; foods: FoodIndex };

/** A serving of a cooked dish goes into today's diary with one tap. */
export function EatServing({ item, food, data, foods }: Props) {
  const t = useTranslations("cooking");
  const mealName = useMealName();
  const today = toDateKey(new Date());
  const [mealId, setMealId] = useState(() => {
    const eatenIn = new Set(data.entries.filter((e) => e.date === today).map((e) => e.mealId));
    return (data.meals.find((m) => !eatenIn.has(m.id)) ?? data.meals.at(-1))?.id ?? "";
  });
  const [savedTo, setSavedTo] = useState<string | null>(null);
  const meal = data.meals.find((m) => m.id === mealId);
  const grams = Math.min(food.pieceGrams ?? item.gramsLeft, item.gramsLeft);

  return (
    <div className="grid min-w-0 gap-2">
      {grams > 0 && meal && (
        <>
          <Label htmlFor="dish-meal">{t("eatIn")}</Label>
          <div className="flex gap-2">
            <NativeSelect id="dish-meal" value={mealId} onChange={(e) => setMealId(e.target.value)}>
              {data.meals.map((m) => (
                <option key={m.id} value={m.id}>
                  {mealName(m)}
                </option>
              ))}
            </NativeSelect>
            <Button
              onClick={() => {
                const macros = macrosForGrams(food, grams);
                addDish({ date: today, mealId, name: food.name, food, recipe: null, grams, macros }, foods);
                setSavedTo(mealName(meal));
              }}
            >
              {t("eat", { grams: Math.round(grams) })}
            </Button>
          </div>
        </>
      )}
      {savedTo && (
        <p className="text-sm" role="status">
          {t("eaten", { meal: savedTo })}
        </p>
      )}
    </div>
  );
}

/** Only for a dish nobody has eaten from: later the products cannot be given back exactly. */
export function UndoCooking({ item, data, onDone }: Pick<Props, "item" | "data"> & { onDone: () => void }) {
  const t = useTranslations("cooking");
  if (!untouchedCooking(item, data.moves)) return null;
  return (
    <Button
      variant="outline"
      className="h-auto min-h-9 min-w-0 whitespace-normal"
      onClick={() => {
        undoCooking(item);
        onDone();
      }}
    >
      <Undo2 />
      {t("undo")}
    </Button>
  );
}
