"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { useHomeStock } from "@/components/pantry/home-stock";
import { RecipeAmountStep } from "@/components/recipes/recipe-amount-step";
import { AmountStep, type AmountContext } from "@/components/scanner/amount-step";
import type { RecipeAmountContext } from "@/components/search/search-dialog";
import { Checkbox } from "@/components/ui/checkbox";
import { FormError } from "@/components/ui/form-error";
import type { FoodEntryInput } from "@/lib/diary/types";
import { useFoodIndex, type FoodIndex } from "@/lib/foods/all-foods";
import type { Food } from "@/lib/foods/types";
import { macrosForGrams } from "@/lib/nutrition";
import { reservedGrams } from "@/lib/pantry/reserve";
import {
  cookedItem,
  isUnknownAmount,
  planRecipeStock,
  planStock,
  toStockUse,
  type StockPlan,
} from "@/lib/pantry/stock";
import { recipeFacts } from "@/lib/recipes/calc";
import { useAppData } from "@/lib/store/store";

type Save = { onSave: (entry: FoodEntryInput) => void };

/** How much of a food was eaten. */
export function FoodAmount({ resolve, onSave, ...context }: AmountContext & Save) {
  const t = useTranslations("scanner");
  const ts = useTranslations("stock");
  const tf = useTranslations("food");
  const data = useAppData();
  const foods = useFoodIndex(data);
  const [fromStock, setFromStock] = useState(true);

  const { food } = context;
  const home = useHomeStock(food, "rest");
  /** A product that was just scanned has no id yet, so it cannot be in the stock. */
  const plan = (grams: number) => ("id" in food && data ? planStock(food as Food, grams, data.pantry, foods) : null);

  return (
    <AmountStep
      {...context}
      submitLabel={t("addToDiary")}
      extra={(grams) => {
        const stock = plan(grams ?? 0);
        if (!stock) return home.question(grams);
        if (isUnknownAmount(stock.item)) return <p className="text-muted-foreground text-xs">{ts("unknown")}</p>;
        const { converted } = stock;
        const reserved = reservedGrams(stock.item.id, data?.reservations ?? []);
        return (
          <StockChoice label={ts("use")} checked={fromStock} onChange={setFromStock}>
            <span className="block">{ts("left", { grams: stock.item.gramsLeft })}</span>
            {reserved > 0 && <span className="block">{ts("reserved", { grams: Math.round(reserved) })}</span>}
            {converted?.state && grams !== null && (
              <span className="block">
                {ts("converted", {
                  grams: Math.round(stock.grams),
                  food: converted.name,
                  state: tf(`stateWeight.${converted.state}`),
                })}
              </span>
            )}
            {stock.grams > stock.item.gramsLeft && (
              <span className="block">{ts("short", { grams: stock.item.gramsLeft })}</span>
            )}
          </StockChoice>
        );
      }}
      onSave={(grams) => {
        if (!home.isReady(grams)) return;
        const saved = resolve();
        const stock = fromStock ? plan(grams) : null;
        // After the plan: what is written down here is what is left once this was eaten.
        home.save(saved, grams);
        onSave({
          ...macrosForGrams(saved, grams),
          note: saved.name,
          foodId: saved.id,
          grams,
          ...(saved.state && { state: saved.state }),
          fromStock: stock ? toStockUse([stock]) : [],
        });
      }}
    />
  );
}

/** How much of a cooked dish was eaten, in grams or servings. */
export function RecipeAmount({ recipe, onSave, ...context }: RecipeAmountContext & Save) {
  const t = useTranslations("scanner");
  const tr = useTranslations("recipes");
  const ts = useTranslations("stock");
  const data = useAppData();
  const foods = useFoodIndex(data);
  const facts = recipeFacts(recipe, foods);
  const [fromStock, setFromStock] = useState(true);

  const plan = (grams: number) =>
    data && facts.grams > 0 ? planRecipeStock(recipe, facts.grams, grams, data.pantry, foods) : [];

  return (
    <RecipeAmountStep
      {...context}
      recipe={recipe}
      amountLabel={tr("amount")}
      submitLabel={t("addToDiary")}
      extra={(grams) => {
        const plans = plan(grams ?? 0);
        const ready = cookedItem(recipe.id, data?.pantry ?? [], foods) !== null;
        return (
          <>
            {facts.missing > 0 && <FormError>{tr("missing", { count: facts.missing })}</FormError>}
            {plans.length > 0 && (
              <StockChoice label={ts(ready ? "use" : "recipe")} checked={fromStock} onChange={setFromStock}>
                {grams !== null && plans.map((p, i) => <PlanLine key={i} plan={p} foods={foods} />)}
                {!ready && plans.length < new Set(recipe.items.map((i) => i.foodId)).size && (
                  <span className="block">{ts("notAll")}</span>
                )}
              </StockChoice>
            )}
          </>
        );
      }}
      onSave={(grams) =>
        onSave({
          ...macrosForGrams(facts.per100, grams),
          note: recipe.name,
          recipeId: recipe.id,
          grams,
          fromStock: fromStock ? toStockUse(plan(grams)) : [],
        })
      }
    />
  );
}

function PlanLine({ plan, foods }: { plan: StockPlan; foods: FoodIndex }) {
  const t = useTranslations("stock");
  const food = foods.get(plan.item.foodId)?.name ?? "";
  if (isUnknownAmount(plan.item)) return <span className="block">{t("lineUnknown", { food })}</span>;
  return plan.grams > plan.item.gramsLeft ? (
    <span className="block">{t("lineShort", { food, grams: plan.item.gramsLeft })}</span>
  ) : (
    <span className="block">{t("line", { food, grams: Math.round(plan.grams) })}</span>
  );
}

type StockChoiceProps = {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  children: React.ReactNode;
};

export function StockChoice({ label, checked, onChange, children }: StockChoiceProps) {
  return (
    <label className="flex items-start gap-2 text-sm">
      <Checkbox checked={checked} onCheckedChange={onChange} />
      <span>
        {label}
        <span className="text-muted-foreground block text-xs tabular-nums">{children}</span>
      </span>
    </label>
  );
}
