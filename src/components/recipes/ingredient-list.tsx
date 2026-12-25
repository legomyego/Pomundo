"use client";

import { useTranslations } from "next-intl";
import { Plus, Trash2 } from "lucide-react";
import { FoodName } from "@/components/diary/food-name";
import { useMacroLine } from "@/components/diary/macro-line";
import { useHomeStock } from "@/components/pantry/home-stock";
import { AmountStep, type AmountContext } from "@/components/scanner/amount-step";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { FoodIndex } from "@/lib/foods/all-foods";
import { macrosForGrams } from "@/lib/nutrition";

/** As it is typed. */
export type IngredientLine = { key: number; foodId: string; grams: string };

type Props = {
  /** value = the grams as a number, NaN = not a number. */
  lines: (IngredientLine & { value: number })[];
  foods: FoodIndex;
  /** Show what is wrong. */
  invalid: boolean;
  onGrams: (key: number, grams: string) => void;
  onRemove: (key: number) => void;
  onAdd: () => void;
};

/** What the dish is made of, with the КБЖУ of each part. */
export function IngredientList({ lines, foods, invalid, onGrams, onRemove, onAdd }: Props) {
  const t = useTranslations("recipes");
  const line = useMacroLine();
  return (
    <section className="space-y-2">
      <h2 className="text-sm font-medium">{t("ingredients")}</h2>
      {lines.length === 0 && <p className="text-muted-foreground text-sm">{t("noIngredients")}</p>}
      <ul className="divide-y">
        {lines.map((l) => {
          const food = foods.get(l.foodId);
          const label = food?.name ?? t("unknownFood");
          return (
            <li key={l.key} className="flex items-center gap-2 py-2">
              <div className="min-w-0 flex-1 text-sm">
                <p className="break-words">
                  <FoodName name={label} state={food?.state} />
                </p>
                {food && l.value > 0 && (
                  <p className="text-muted-foreground text-xs tabular-nums">{line(macrosForGrams(food, l.value))}</p>
                )}
              </div>
              <Input
                inputMode="decimal"
                autoComplete="off"
                className="w-20 text-right"
                aria-label={t("ingredientGrams", { name: label })}
                aria-invalid={(invalid && !(l.value > 0)) || undefined}
                value={l.grams}
                onChange={(e) => onGrams(l.key, e.target.value)}
              />
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label={t("removeIngredient", { name: label })}
                onClick={() => onRemove(l.key)}
              >
                <Trash2 />
              </Button>
            </li>
          );
        })}
      </ul>
      <Button type="button" variant="outline" className="w-full" onClick={onAdd}>
        <Plus />
        {t("addIngredient")}
      </Button>
    </section>
  );
}

/** How much of a product goes into the dish. */
export function IngredientAmount({
  resolve,
  onSave,
  ...context
}: AmountContext & { onSave: (foodId: string, grams: number) => void }) {
  const t = useTranslations("recipes");
  const tf = useTranslations("food");
  const { food } = context;
  const home = useHomeStock(food, "whole");
  return (
    <AmountStep
      {...context}
      amountLabel={food.state ? tf(`amount.${food.state}`) : t("ingredientAmount")}
      submitLabel={t("ingredientAdd")}
      extra={home.question}
      onSave={(grams) => {
        if (!home.isReady(grams)) return;
        const saved = resolve();
        home.save(saved, grams);
        onSave(saved.id, grams);
      }}
    />
  );
}
