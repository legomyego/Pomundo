"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { useHomeStock } from "@/components/pantry/home-stock";
import { RecipeAmountStep } from "@/components/recipes/recipe-amount-step";
import { AmountStep, type AmountContext } from "@/components/scanner/amount-step";
import type { RecipeAmountContext } from "@/components/search/search-dialog";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/select";
import type { PlannedInput } from "@/lib/planner/actions";
import { foodPortion, recipePortion } from "@/lib/planner/portion";
import { BUY, type Buy } from "@/lib/planner/types";

type Dish = Omit<PlannedInput, "date" | "mealId">;
type Save = { onSave: (dish: Dish) => void };

export function PlanFoodAmount({ resolve, onSave, ...context }: AmountContext & Save) {
  const t = useTranslations("planner");
  const home = useHomeStock(context.food, "whole");
  return (
    <AmountStep
      {...context}
      submitLabel={t("toPlan")}
      extra={home.question}
      onSave={(grams) => {
        if (!home.isReady(grams)) return;
        const food = resolve();
        home.save(food, grams);
        onSave({
          ...foodPortion(food, grams),
          buy: "portion",
        });
      }}
    />
  );
}

/** How much of the dish will be eaten, and for how much of it to buy products. */
export function PlanRecipeAmount({ recipe, onSave, ...context }: RecipeAmountContext & Save) {
  const t = useTranslations("planner");
  const [buy, setBuy] = useState<Buy>("portion");
  return (
    <RecipeAmountStep
      {...context}
      recipe={recipe}
      amountLabel={t("amount")}
      submitLabel={t("toPlan")}
      extra={() => (
        <div className="grid gap-2">
          <Label htmlFor="plan-buy">{t("buy")}</Label>
          <NativeSelect id="plan-buy" value={buy} onChange={(e) => setBuy(e.target.value as Buy)}>
            {BUY.map((b) => (
              <option key={b} value={b}>
                {t(`buyFor.${b}`, { n: recipe.servings })}
              </option>
            ))}
          </NativeSelect>
        </div>
      )}
      onSave={(grams, { per100 }) => onSave({ ...recipePortion(recipe, per100, grams), buy })}
    />
  );
}
