"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { useMealName } from "@/components/diary/meal-name";
import { useMissingLine } from "@/components/suggest/amounts";
import { useDayContext } from "@/components/suggest/use-day-context";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/select";
import type { FoodIndex } from "@/lib/foods/all-foods";
import { parseNumber } from "@/lib/numbers";
import { macrosForGrams } from "@/lib/nutrition";
import { plannerActions } from "@/lib/planner/actions";
import { BUY, type Buy } from "@/lib/planner/types";
import { recipeFacts } from "@/lib/recipes/calc";
import type { Recipe } from "@/lib/recipes/types";
import type { AppData } from "@/lib/store/data";
import { mealsToCome, mergeMissing } from "@/lib/suggest/day";
import { missingFor } from "@/lib/suggest/sources";
import { useToday } from "@/lib/use-today";

const MAX_SERVINGS = 100;

type Props = { recipe: Recipe; data: AppData; foods: FoodIndex; onClose: () => void };

/** What a dish lacks at home, and one button that plans it and puts the rest on the shopping list. */
export function RecipePlanDialog({ recipe, data, foods, onClose }: Props) {
  const t = useTranslations("restDay");
  const tp = useTranslations("planner");
  const td = useTranslations("diary");
  const mealName = useMealName();
  const missingLine = useMissingLine(foods);
  const today = useToday();
  const [date, setDate] = useState(today);
  const [mealId, setMealId] = useState(
    () => (mealsToCome(data.meals, data.entries, data.planned, today)[0] ?? data.meals.at(-1))?.id ?? "",
  );
  const [servings, setServings] = useState("1");
  const [buy, setBuy] = useState<Buy>("portion");
  const context = useDayContext(data, foods, date || today);

  const facts = recipeFacts(recipe, foods);
  const wanted = parseNumber(servings) ?? 0;
  const valid = wanted > 0 && wanted <= MAX_SERVINGS && facts.grams > 0 && date >= today && mealId !== "";
  const grams = Math.round(facts.servingGrams * wanted);
  const missing =
    valid && buy !== "none"
      ? mergeMissing(missingFor(context, [{ foodId: null, recipeId: recipe.id, grams, buy }]).flat())
      : [];

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!valid) return;
    plannerActions.add({
      ...macrosForGrams(facts.per100, grams),
      date,
      mealId,
      name: recipe.name,
      foodId: null,
      recipeId: recipe.id,
      grams,
      state: null,
      buy,
    });
    onClose();
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        closeLabel={td("close")}
        onOpenAutoFocus={(e) => e.preventDefault()}
      >
        <DialogHeader>
          <DialogTitle className="pr-6 leading-tight">{t("recipeTitle", { name: recipe.name })}</DialogTitle>
          <DialogDescription>{t("recipeHint")}</DialogDescription>
        </DialogHeader>
        <form className="grid min-w-0 gap-4" onSubmit={handleSubmit}>
          <div className="grid grid-cols-2 items-end gap-3">
            <div className="grid min-w-0 gap-2">
              <Label htmlFor="recipe-plan-day">{t("day")}</Label>
              <Input
                id="recipe-plan-day"
                type="date"
                required
                min={today}
                value={date}
                onChange={(e) => setDate(e.target.value)}
              />
            </div>
            <div className="grid min-w-0 gap-2">
              <Label htmlFor="recipe-plan-meal">{t("meal")}</Label>
              <NativeSelect id="recipe-plan-meal" value={mealId} onChange={(e) => setMealId(e.target.value)}>
                {data.meals.map((m) => (
                  <option key={m.id} value={m.id}>
                    {mealName(m)}
                  </option>
                ))}
              </NativeSelect>
            </div>
          </div>
          <div className="grid gap-2">
            <Label htmlFor="recipe-plan-servings">{t("servings")}</Label>
            <Input
              id="recipe-plan-servings"
              inputMode="decimal"
              autoComplete="off"
              value={servings}
              aria-invalid={wanted <= 0 || undefined}
              onChange={(e) => setServings(e.target.value)}
            />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="recipe-plan-buy">{tp("buy")}</Label>
            <NativeSelect id="recipe-plan-buy" value={buy} onChange={(e) => setBuy(e.target.value as Buy)}>
              {BUY.map((b) => (
                <option key={b} value={b}>
                  {tp(`buyFor.${b}`, { n: recipe.servings })}
                </option>
              ))}
            </NativeSelect>
          </div>
          {valid && buy !== "none" && (
            <p className="text-sm break-words" aria-live="polite">
              {missing.length > 0 ? t("toBuy", { foods: missingLine(missing) }) : t("allHome")}
            </p>
          )}
          <DialogFooter>
            <Button type="submit" disabled={!valid}>
              {t(missing.length > 0 ? "toPlanAndShop" : "toPlan")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
