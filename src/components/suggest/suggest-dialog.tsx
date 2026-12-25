"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { Minus, Plus } from "lucide-react";
import { FoodName } from "@/components/diary/food-name";
import { useMacroLine } from "@/components/diary/macro-line";
import { MealSelect } from "@/components/diary/meal-select";
import { AppDialog } from "@/components/layout/app-dialog";
import { usePartAmount } from "@/components/suggest/amounts";
import { useDayContext } from "@/components/suggest/use-day-context";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { addDishes } from "@/lib/diary/add-dish";
import { firstFreeMeal } from "@/lib/diary/first-free-meal";
import { type FoodIndex } from "@/lib/foods/all-foods";
import type { Macros } from "@/lib/nutrition";
import { freeStock } from "@/lib/pantry/reserve";
import type { AppData } from "@/lib/store/data";
import { partId } from "@/lib/suggest/day";
import { useSuggestChoices } from "@/lib/suggest/skip";
import { selectable, sources } from "@/lib/suggest/sources";
import { suggestMeals, type Suggestion } from "@/lib/suggest/suggest";
import { useToday } from "@/lib/use-today";

const PAGE = 5;
const MIN_KCAL = 50; // Less than this is not worth a meal.

type Props = {
  open: boolean;
  onClose: () => void;
  data: AppData;
  foods: FoodIndex;
  date: string;
  /** Target of the day minus what was eaten. */
  left: Macros;
};

/** What to eat for the calories that are left, out of the stock at home. */
export function SuggestDialog({ open, onClose, ...props }: Props) {
  const t = useTranslations("suggest");
  return (
    <AppDialog open={open} onClose={onClose} title={t("title")} hint={t("hint")} placement="top" noFocus>
      <Suggestions onClose={onClose} {...props} />
    </AppDialog>
  );
}

function Suggestions({ onClose, data, foods, date, left }: Omit<Props, "open">) {
  const t = useTranslations("suggest");
  const te = useTranslations("expiry");
  const line = useMacroLine();
  const amount = usePartAmount();
  const [choices, choose] = useSuggestChoices();
  // It may be for a day that is over, but the stock is as it is today.
  const context = useDayContext(data, foods, useToday(), choices);
  const { inStock, input } = useMemo(
    () => ({ inStock: selectable(context).filter((f) => f.home), input: sources(context, freeStock(data), false) }),
    [context, data],
  );

  const { meals } = data;
  const [mealId, setMealId] = useState(() => firstFreeMeal(data, date));
  const [mealsLeft, setMealsLeft] = useState(() => {
    const used = new Set(data.entries.filter((e) => e.date === date).map((e) => e.mealId));
    return Math.max(meals.filter((m) => !used.has(m.id)).length, 1);
  });
  const [shown, setShown] = useState(PAGE);

  const { kcal, protein, fat, carbs } = left;
  const target = useMemo<Macros>(() => {
    const share = (v: number) => Math.max(v, 0) / mealsLeft;
    return { kcal: share(kcal), protein: share(protein), fat: share(fat), carbs: share(carbs) };
  }, [kcal, protein, fat, carbs, mealsLeft]);

  const enough = target.kcal >= MIN_KCAL;
  const suggestions = useMemo(() => (enough ? suggestMeals({ target, ...input }) : []), [enough, target, input]);

  function save(suggestion: Suggestion) {
    addDishes(
      suggestion.parts.map((part) => ({ ...part, date, mealId, name: (part.recipe ?? part.food)!.name })),
      foods,
    );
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
          <MealSelect id="suggest-meal" value={mealId} meals={meals} onChange={setMealId} />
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
              {s.parts.map((part) => (
                <li key={partId(part)} className="flex justify-between gap-3">
                  <span className="min-w-0 break-words">
                    <FoodName name={(part.food ?? part.recipe)!.name} state={part.food?.state} />
                  </span>
                  <span className="shrink-0 tabular-nums">{amount(part)}</span>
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
          {inStock.map(({ food, on }) => (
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
          ))}
        </div>
      </details>
    </div>
  );
}
