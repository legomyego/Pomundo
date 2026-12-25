"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { useMacroLine } from "@/components/diary/macro-line";
import { AppDialog } from "@/components/layout/app-dialog";
import { usePrice } from "@/components/pantry/use-price";
import { RecipeSelect } from "@/components/recipes/recipe-select";
import { Button } from "@/components/ui/button";
import { DialogFooter } from "@/components/ui/dialog";
import { FormError } from "@/components/ui/form-error";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { addDays, toDateKey } from "@/lib/dates";
import type { FoodIndex } from "@/lib/foods/all-foods";
import { MAX_DISH_GRAMS, MAX_SERVINGS } from "@/lib/max-amounts";
import { formatInput, parseNumber, round2 } from "@/lib/numbers";
import { macrosForGrams } from "@/lib/nutrition";
import { cook, cookedNutrients, MAX_KCAL } from "@/lib/pantry/cook";
import { priceList, servingCost } from "@/lib/pantry/cost";
import { dishLines } from "@/lib/pantry/dish-lines";
import { recipeFacts } from "@/lib/recipes/calc";
import { byName } from "@/lib/recipes/find";
import { canExtend, type AppData } from "@/lib/store/data";

/** Cooked food keeps for 3–4 days in the fridge, see README. */
const FRIDGE_DAYS = 3;

type Props = {
  open: boolean;
  onClose: () => void;
  /** Chosen at first, null = the first one by name. */
  recipeId: string | null;
  data: AppData;
  foods: FoodIndex;
};

/** A dish was cooked for several days: its products leave the stock and the servings go in. */
export function CookDialog({ open, onClose, ...props }: Props) {
  const t = useTranslations("cooking");
  return (
    <AppDialog open={open} onClose={onClose} title={t("title")} hint={t("hint")} noFocus>
      <CookForm onClose={onClose} {...props} />
    </AppDialog>
  );
}

function CookForm({ onClose, recipeId, data, foods }: Omit<Props, "open">) {
  const t = useTranslations("cooking");
  const tr = useTranslations("recipes");
  const td = useTranslations("diary");
  const line = useMacroLine();
  const price = usePrice();
  const recipes = [...data.recipes].sort(byName);
  const first = recipes.find((r) => r.id === recipeId) ?? recipes[0];
  const [id, setId] = useState(first.id);
  const [servings, setServings] = useState(formatInput(first.servings));
  /** null = as in the recipe. */
  const [weight, setWeight] = useState<string | null>(null);
  const [bestBefore, setBestBefore] = useState(() => addDays(toDateKey(new Date()), FRIDGE_DAYS));

  const recipe = recipes.find((r) => r.id === id) ?? first;
  const facts = recipeFacts(recipe, foods);
  const wanted = parseNumber(servings) ?? 0;
  const count = wanted > 0 && wanted <= MAX_SERVINGS ? wanted : 0;
  const expected = facts.servingGrams * count;
  const grams = weight === null ? round2(expected) : (parseNumber(weight) ?? 0);
  const weighed = count > 0 && grams > 0 && grams <= MAX_DISH_GRAMS;
  const nutrients = weighed ? cookedNutrients({ recipe, servings: count, grams }, foods) : null;
  const tooLight = nutrients !== null && nutrients.kcal > MAX_KCAL;
  const cost = servingCost(recipe, priceList(data, foods), foods);
  const dated = canExtend(data);

  // Somebody else's products are set aside in the same stock, but what is cooked is cooked.
  const lines = dishLines(recipe, count, data.pantry, foods);

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    cook({ recipe, servings: count, grams, bestBefore: (dated && bestBefore) || null }, foods);
    onClose();
  }

  return (
    <form className="grid min-w-0 gap-4" onSubmit={handleSubmit}>
      <div className="grid gap-2">
        <Label htmlFor="cook-recipe">{t("recipe")}</Label>
        <RecipeSelect
          id="cook-recipe"
          recipes={recipes}
          value={recipe.id}
          onChange={(r) => {
            setId(r.id);
            setServings(formatInput(r.servings));
            setWeight(null);
          }}
        />
      </div>

      <div className="grid grid-cols-2 items-end gap-3">
        <div className="grid gap-2">
          <Label htmlFor="cook-servings">{t("servings")}</Label>
          <Input
            id="cook-servings"
            inputMode="decimal"
            autoComplete="off"
            value={servings}
            aria-invalid={count === 0 || undefined}
            onChange={(e) => setServings(e.target.value)}
          />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="cook-weight">{t("weight")}</Label>
          <Input
            id="cook-weight"
            inputMode="decimal"
            autoComplete="off"
            value={weight ?? (count > 0 ? formatInput(expected) : "")}
            aria-invalid={!weighed || tooLight || undefined}
            onChange={(e) => setWeight(e.target.value)}
          />
        </div>
      </div>
      <p className="text-muted-foreground text-xs">{t("weightHint")}</p>

      {nutrients && !tooLight && (
        <p className="text-sm tabular-nums" aria-live="polite">
          <span className="font-medium">{tr("perServing", { grams: Math.round(grams / count) })}:</span>{" "}
          {line(macrosForGrams(nutrients, grams / count))}
          {cost && (
            <span className="text-muted-foreground block text-xs">
              {t("cost", { price: price(cost.cents) })}
              {cost.unpriced.length > 0 && ` ${t("costWithout", { foods: cost.unpriced.join(", ") })}`}
            </span>
          )}
        </p>
      )}
      {tooLight && <FormError>{t("tooLight")}</FormError>}
      {facts.missing > 0 && <FormError>{tr("missing", { count: facts.missing })}</FormError>}

      {dated && (
        <div className="grid gap-2">
          <Label htmlFor="cook-date">{t("bestBefore")}</Label>
          <Input id="cook-date" type="date" value={bestBefore} onChange={(e) => setBestBefore(e.target.value)} />
          <p className="text-muted-foreground text-xs">{t("bestBeforeHint")}</p>
        </div>
      )}

      {lines.length > 0 && (
        <section>
          <h3 className="text-sm font-medium">{t("products")}</h3>
          <ul className="divide-y text-sm">
            {lines.map((l) => (
              <li key={l.foodId + l.name} className="flex justify-between gap-3 py-1.5">
                <span className="min-w-0 break-words">{l.name ?? t("unknownFood")}</span>
                <span className="shrink-0 text-right tabular-nums">
                  {t("grams", { grams: Math.round(l.grams) })}
                  {l.missing >= 1 && (
                    <span className="text-muted-foreground block text-xs">
                      {l.taken < 1 ? t("none") : t("missing", { grams: Math.ceil(l.missing) })}
                    </span>
                  )}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose}>
          {td("cancel")}
        </Button>
        <Button type="submit" disabled={!weighed || tooLight || facts.missing > 0}>
          {t("save")}
        </Button>
      </DialogFooter>
    </form>
  );
}
