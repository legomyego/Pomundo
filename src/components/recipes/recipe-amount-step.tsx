"use client";

import { useTranslations } from "next-intl";
import { AmountStep } from "@/components/scanner/amount-step";
import type { RecipeAmountContext } from "@/components/search/search-dialog";
import { useFoodIndex } from "@/lib/foods/all-foods";
import { recipeFacts, type RecipeFacts } from "@/lib/recipes/calc";
import { useAppData } from "@/lib/store/store";

type Props = RecipeAmountContext & {
  submitLabel: string;
  amountLabel?: string;
  extra?: (grams: number | null) => React.ReactNode;
  onSave: (grams: number, facts: RecipeFacts) => void;
};

/** How much of a dish by its recipe, in grams or servings. What the amount is for depends on the screen. */
export function RecipeAmountStep({ recipe, onSave, ...step }: Props) {
  const tr = useTranslations("recipes");
  const facts = recipeFacts(recipe, useFoodIndex(useAppData()));
  return (
    <AmountStep
      {...step}
      food={{ name: recipe.name, ...facts.per100 }}
      quick={[1, 0.5, 2].map((n) => ({
        label: tr("servingsQuick", { n, grams: Math.round(facts.servingGrams * n) }),
        grams: facts.servingGrams * n,
      }))}
      onSave={(grams) => onSave(grams, facts)}
    />
  );
}
