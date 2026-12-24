"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { Minus, Plus } from "lucide-react";
import { useMacroLine } from "@/components/diary/macro-line";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/select";
import { addDish } from "@/lib/diary/add-dish";
import type { MealSlot } from "@/lib/diary/types";
import { useFoodIndex, type FoodIndex } from "@/lib/foods/all-foods";
import { isDish } from "@/lib/foods/kinds";
import type { Macros } from "@/lib/nutrition";
import { toDateKey } from "@/lib/dates";
import { daysToExpiry, SOON_DAYS } from "@/lib/pantry/expiry";
import { freeStock } from "@/lib/pantry/reserve";
import { cookedItem, planIngredients } from "@/lib/pantry/stock";
import type { PantryItem } from "@/lib/pantry/types";
import { recipeFacts } from "@/lib/recipes/calc";
import type { Recipe } from "@/lib/recipes/types";
import type { AppData } from "@/lib/store/data";
import { useAppData } from "@/lib/store/store";
import { useSuggestChoices } from "@/lib/suggest/skip";
import { isIngredient, suggestMeals, type Suggestion } from "@/lib/suggest/suggest";

const PAGE = 5;
const MIN_KCAL = 50; // Less than this is not worth a meal.

type Props = {
  open: boolean;
  onClose: () => void;
  date: string;
  /** Target of the day minus what was eaten. */
  left: Macros;
  mealName: (meal: MealSlot) => string;
};

/** What to eat for the calories that are left, out of the stock at home. */
export function SuggestDialog({ open, onClose, ...props }: Props) {
  const t = useTranslations("suggest");
  const td = useTranslations("diary");
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        closeLabel={td("close")}
        className="top-4 max-h-[calc(100dvh-2rem)] translate-y-0 overflow-y-auto"
        onOpenAutoFocus={(e) => e.preventDefault()}
      >
        <DialogHeader>
          <DialogTitle className="pr-6 leading-tight">{t("title")}</DialogTitle>
          <DialogDescription>{t("hint")}</DialogDescription>
        </DialogHeader>
        <Suggestions onClose={onClose} {...props} />
      </DialogContent>
    </Dialog>
  );
}

/** Grams of the dish the stock is enough for. 0 = an ingredient is missing. */
function dishGrams(recipe: Recipe, grams: number, pantry: PantryItem[], foods: FoodIndex): number {
  const plans = planIngredients(recipe, grams, grams, pantry, foods);
  if (plans.length < new Set(recipe.items.map((i) => i.foodId)).size) return 0;
  // Two ingredients may come from one stock item, such as dry and cooked rice.
  const needed = new Map<PantryItem, number>();
  for (const p of plans) needed.set(p.item, (needed.get(p.item) ?? 0) + p.grams);
  return grams * Math.min(...[...needed].map(([item, need]) => item.gramsLeft / need));
}

function useStockForSuggestions(data: AppData | null, foods: FoodIndex, choices: Record<string, boolean>) {
  const today = toDateKey(new Date());
  return useMemo(() => {
    const pantry = data ? freeStock(data) : [];
    // Dates are taken from the whole stock: what is set aside does not change them.
    const days = new Map((data?.pantry ?? []).map((i) => [i.foodId, daysToExpiry(i, today)]));
    const isExpired = (foodId: string) => (days.get(foodId) ?? 0) < 0;
    const isUrgent = (foodId: string) => !isExpired(foodId) && (days.get(foodId) ?? Infinity) <= SOON_DAYS;
    const inStock = pantry.flatMap((item) => {
      const food = foods.get(item.foodId);
      return food && item.gramsLeft > 0
        ? [{ food, gramsLeft: item.gramsLeft, urgent: isUrgent(food.id), expired: isExpired(food.id) }]
        : [];
    });
    const recipes = (data?.recipes ?? []).flatMap((recipe) => {
      const { per100, servingGrams, grams, missing } = recipeFacts(recipe, foods);
      // A cooked dish is among the foods.
      const gramsMax = missing > 0 || cookedItem(recipe.id, pantry, foods) ? 0 : dishGrams(recipe, grams, pantry, foods);
      const ids = recipe.items.map((i) => i.foodId);
      return gramsMax > 0 && !ids.some(isExpired)
        ? [{ recipe, per100, servingGrams, gramsMax, urgent: ids.some(isUrgent) }]
        : [];
    });
    return {
      inStock,
      recipes,
      used: inStock.filter(({ food, expired }) => choices[food.id] ?? !(expired || isIngredient(food))),
    };
  }, [data, foods, choices, today]);
}

function Suggestions({ onClose, date, left, mealName }: Omit<Props, "open">) {
  const t = useTranslations("suggest");
  const tf = useTranslations("food");
  const te = useTranslations("expiry");
  const line = useMacroLine();
  const data = useAppData();
  const foods = useFoodIndex(data);
  const [choices, choose] = useSuggestChoices();
  const { inStock, recipes, used } = useStockForSuggestions(data, foods, choices);

  const meals = data?.meals ?? [];
  const eatenIn = new Set(data?.entries.filter((e) => e.date === date).map((e) => e.mealId));
  const free = meals.filter((m) => !eatenIn.has(m.id));
  const [mealId, setMealId] = useState(() => (free[0] ?? meals.at(-1))?.id ?? "");
  const [mealsLeft, setMealsLeft] = useState(() => Math.max(free.length, 1));
  const [shown, setShown] = useState(PAGE);

  const { kcal, protein, fat, carbs } = left;
  const target = useMemo<Macros>(() => {
    const share = (v: number) => Math.max(v, 0) / mealsLeft;
    return { kcal: share(kcal), protein: share(protein), fat: share(fat), carbs: share(carbs) };
  }, [kcal, protein, fat, carbs, mealsLeft]);

  const enough = target.kcal >= MIN_KCAL;
  const suggestions = useMemo(
    () => (enough ? suggestMeals({ target, foods: used, recipes }) : []),
    [enough, target, used, recipes],
  );

  if (!data) return null;

  function save(suggestion: Suggestion) {
    for (const part of suggestion.parts) {
      addDish({ ...part, date, mealId, name: (part.recipe ?? part.food)!.name }, foods);
    }
    onClose();
  }

  if (inStock.length === 0) {
    return (
      <p className="text-sm">
        {t.rich("noStock", {
          link: (chunks) => (
            <Link href="/pantry" className="text-primary underline underline-offset-4">
              {chunks}
            </Link>
          ),
        })}
      </p>
    );
  }

  return (
    <div className="grid min-w-0 gap-4">
      <div className="grid grid-cols-2 items-end gap-3">
        <div className="grid gap-2">
          <Label htmlFor="suggest-meal">{t("meal")}</Label>
          <NativeSelect id="suggest-meal" value={mealId} onChange={(e) => setMealId(e.target.value)}>
            {meals.map((m) => (
              <option key={m.id} value={m.id}>
                {mealName(m)}
              </option>
            ))}
          </NativeSelect>
        </div>
        <div className="grid gap-2">
          <span className="text-sm leading-none font-medium">{t("mealsLeft")}</span>
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="icon"
              aria-label={t("fewer")}
              disabled={mealsLeft <= 1}
              onClick={() => setMealsLeft((n) => n - 1)}
            >
              <Minus />
            </Button>
            <span className="w-6 text-center tabular-nums" aria-live="polite">
              {mealsLeft}
            </span>
            <Button
              variant="outline"
              size="icon"
              aria-label={t("more")}
              disabled={mealsLeft >= 8}
              onClick={() => setMealsLeft((n) => n + 1)}
            >
              <Plus />
            </Button>
          </div>
        </div>
      </div>

      {enough ? (
        <p className="text-sm tabular-nums">
          {t("target")}: {line(target)}
        </p>
      ) : (
        <p className="text-sm">{t("nothingLeft")}</p>
      )}

      {enough && suggestions.length === 0 && <p className="text-sm">{t("nothingFits")}</p>}
      {suggestions.length > 0 && !suggestions[0].fits && (
        <p className="text-muted-foreground text-sm">{t("onlyNear")}</p>
      )}

      <ul className="grid gap-3">
        {suggestions.slice(0, shown).map((s) => (
          <li key={s.key} className="grid gap-2 rounded-lg border p-3">
            {s.urgent && <p className="text-xs font-medium">{te("eatFirst")}</p>}
            <ul className="text-sm">
              {s.parts.map(({ food, recipe, grams }) => (
                <li key={(food ?? recipe)!.id} className="flex justify-between gap-3">
                  <span className="min-w-0 break-words">
                    {(food ?? recipe)!.name}
                    {food?.state && <span className="text-muted-foreground"> · {tf(`stateWeight.${food.state}`)}</span>}
                  </span>
                  <span className="shrink-0 tabular-nums">
                    {food?.pieceGrams && !isDish(food) && grams % food.pieceGrams === 0
                      ? t("pieces", { n: grams / food.pieceGrams, grams })
                      : t("grams", { grams })}
                  </span>
                </li>
              ))}
            </ul>
            <div className="flex items-center justify-between gap-3">
              <span className="text-muted-foreground text-xs tabular-nums">{line(s.total)}</span>
              <Button size="sm" onClick={() => save(s)}>
                {t("save")}
              </Button>
            </div>
          </li>
        ))}
      </ul>
      {suggestions.length > shown && (
        <Button variant="outline" onClick={() => setShown((n) => n + PAGE)}>
          {t("showMore")}
        </Button>
      )}

      <details>
        <summary className="cursor-pointer text-sm font-medium">{t("choose")}</summary>
        <div className="mt-2 flex flex-wrap gap-2">
          {inStock.map(({ food }) => {
            const on = used.some((u) => u.food.id === food.id);
            return (
              <Button
                key={food.id}
                size="sm"
                variant={on ? "default" : "outline"}
                aria-pressed={on}
                className="h-auto min-h-8 text-left whitespace-normal"
                onClick={() => choose(food.id, !on)}
              >
                {food.name}
              </Button>
            );
          })}
        </div>
      </details>
    </div>
  );
}
