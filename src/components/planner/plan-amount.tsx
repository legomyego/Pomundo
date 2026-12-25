"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { useHomeStock } from "@/components/pantry/home-stock";
import { AmountStep, type AmountContext } from "@/components/scanner/amount-step";
import type { RecipeAmountContext } from "@/components/search/search-dialog";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/select";
import { useFoodIndex } from "@/lib/foods/all-foods";
import { macrosForGrams } from "@/lib/nutrition";
import type { PlannedInput } from "@/lib/planner/actions";
import { BUY, type Buy } from "@/lib/planner/types";
import { recipeFacts } from "@/lib/recipes/calc";
import { useAppData } from "@/lib/store/store";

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
          ...macrosForGrams(food, grams),
          name: food.name,
          foodId: food.id,
          recipeId: null,
          grams,
          state: food.state ?? null,
          buy: "portion",
        });
      }}
    />
  );
}

/** How much of the dish will be eaten, and for how much of it to buy products. */
export function PlanRecipeAmount({ recipe, onSave, ...context }: RecipeAmountContext & Save) {
  const t = useTranslations("planner");
  const tr = useTranslations("recipes");
  const data = useAppData();
  const facts = recipeFacts(recipe, useFoodIndex(data));
  const [buy, setBuy] = useState<Buy>("portion");
  return (
    <AmountStep
      {...context}
      food={{ name: recipe.name, ...facts.per100 }}
      amountLabel={t("amount")}
      submitLabel={t("toPlan")}
      quick={[1, 0.5, 2].map((n) => ({
        label: tr("servingsQuick", { n, grams: Math.round(facts.servingGrams * n) }),
        grams: facts.servingGrams * n,
      }))}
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
      onSave={(grams) =>
        onSave({
          ...macrosForGrams(facts.per100, grams),
          name: recipe.name,
          foodId: null,
          recipeId: recipe.id,
          grams,
          state: null,
          buy,
        })
      }
    />
  );
}
