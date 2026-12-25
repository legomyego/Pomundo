"use client";

import { AppDialog } from "@/components/layout/app-dialog";
import { useState } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { CookingPot, X } from "lucide-react";
import { RecipeSelect } from "@/components/recipes/recipe-select";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { fromDateKey, toDateKey } from "@/lib/dates";
import type { FoodIndex } from "@/lib/foods/all-foods";
import { shortName } from "@/lib/household/types";
import { MAX_SERVINGS } from "@/lib/max-amounts";
import { formatInput, parseNumber } from "@/lib/numbers";
import { dishLines } from "@/lib/pantry/dish-lines";
import { freeStock, plannedDishes, reserveActions } from "@/lib/pantry/reserve";
import { byName } from "@/lib/recipes/find";
import { shoppingActions } from "@/lib/shopping/actions";
import type { AppData } from "@/lib/store/data";

type Props = { data: AppData; foods: FoodIndex };

/** Dishes that somebody at home is going to cook, with the food set aside for them. */
export function PlannedDishes({ data, foods }: Props) {
  const t = useTranslations("reserve");
  const format = useFormatter();
  const [planning, setPlanning] = useState(false);
  const dishes = plannedDishes(data);
  // Without families in the database there is nowhere to save it.
  if (!data.people || (data.recipes.length === 0 && dishes.length === 0)) return null;

  const itemName = (itemId: string) => {
    const item = data.pantry.find((i) => i.id === itemId);
    return (item && foods.get(item.foodId)?.name) ?? "";
  };

  return (
    <section className="space-y-2">
      {dishes.length > 0 && (
        <>
          <h2 className="text-sm font-medium">{t("title")}</h2>
          <ul className="space-y-2">
            {dishes.map((dish) => (
              <li key={dish.key} className="flex items-start gap-2 rounded-lg border px-3 py-2 text-sm">
                <div className="min-w-0 flex-1">
                  <p className="font-medium break-words">{dish.label}</p>
                  <p className="text-muted-foreground text-xs">
                    {[
                      dish.plannedFor &&
                        format.dateTime(fromDateKey(dish.plannedFor), { day: "numeric", month: "long" }),
                      data.people!.length > 1 && shortName(dish.person?.name ?? null),
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </p>
                  <p className="text-xs tabular-nums">
                    {dish.parts
                      .map((r) => t("part", { food: itemName(r.itemId), grams: Math.round(r.grams) }))
                      .join(", ")}
                  </p>
                </div>
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label={t("cancel", { name: dish.label ?? "" })}
                  title={t("cancel", { name: dish.label ?? "" })}
                  onClick={() => reserveActions.cancel(dish)}
                >
                  <X />
                </Button>
              </li>
            ))}
          </ul>
        </>
      )}
      {data.recipes.length > 0 && (
        <Button variant="outline" className="w-full" onClick={() => setPlanning(true)}>
          <CookingPot />
          {t("plan")}
        </Button>
      )}
      <AppDialog open={planning} onClose={() => setPlanning(false)} title={t("plan")} hint={t("hint")}>
        <PlanForm data={data} foods={foods} onClose={() => setPlanning(false)} />
      </AppDialog>
    </section>
  );
}

function PlanForm({ data, foods, onClose }: Props & { onClose: () => void }) {
  const t = useTranslations("reserve");
  const recipes = [...data.recipes].sort(byName);
  const [recipeId, setRecipeId] = useState(recipes[0].id);
  const [servings, setServings] = useState(formatInput(recipes[0].servings));
  const [date, setDate] = useState(() => toDateKey(new Date()));
  const [toBuy, setToBuy] = useState(true);

  const recipe = recipes.find((r) => r.id === recipeId) ?? recipes[0];
  const wanted = parseNumber(servings);
  const valid = wanted !== null && wanted > 0 && wanted <= MAX_SERVINGS;
  const lines = dishLines(recipe, valid ? wanted : 0, freeStock(data), foods);
  const missing = lines.filter((l) => l.missing >= 1);
  const uses = lines.flatMap((l) => (l.itemId && l.taken > 0 ? [{ itemId: l.itemId, grams: l.taken }] : []));
  const buying = toBuy && missing.length > 0;

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (uses.length > 0) reserveActions.reserve(uses, { recipeId: recipe.id, label: recipe.name, plannedFor: date });
    if (buying) shoppingActions.addMissing(missing.map((l) => ({ foodId: l.foodId, grams: Math.ceil(l.missing) })));
    onClose();
  }

  return (
    <form className="grid min-w-0 gap-4" onSubmit={handleSubmit}>
      <div className="grid gap-2">
        <Label htmlFor="plan-recipe">{t("recipe")}</Label>
        <RecipeSelect
          id="plan-recipe"
          recipes={recipes}
          value={recipe.id}
          onChange={(r) => {
            setRecipeId(r.id);
            setServings(formatInput(r.servings));
          }}
        />
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div className="grid gap-2">
          <Label htmlFor="plan-servings">{t("servings")}</Label>
          <Input
            id="plan-servings"
            inputMode="decimal"
            autoComplete="off"
            value={servings}
            aria-invalid={!valid || undefined}
            onChange={(e) => setServings(e.target.value)}
          />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="plan-date">{t("date")}</Label>
          <Input id="plan-date" type="date" required value={date} onChange={(e) => setDate(e.target.value)} />
        </div>
      </div>
      <ul className="divide-y text-sm">
        {lines.map((l) => (
          <li key={l.foodId + l.name} className="flex justify-between gap-3 py-1.5">
            <span className="min-w-0 break-words">{l.name ?? t("unknownFood")}</span>
            <span className="shrink-0 text-right tabular-nums">
              {t("grams", { grams: Math.round(l.grams) })}
              {l.missing >= 1 && (
                <span className="text-destructive block text-xs">{t("missing", { grams: Math.ceil(l.missing) })}</span>
              )}
            </span>
          </li>
        ))}
      </ul>
      {missing.length > 0 && (
        <label className="flex items-center gap-2 text-sm">
          <Checkbox className="mt-0" checked={toBuy} onCheckedChange={setToBuy} />
          {t("toBuy")}
        </label>
      )}
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose}>
          {t("back")}
        </Button>
        <Button type="submit" disabled={uses.length === 0 && !buying}>
          {uses.length > 0 ? t("save") : t("onlyBuy")}
        </Button>
      </DialogFooter>
    </form>
  );
}
