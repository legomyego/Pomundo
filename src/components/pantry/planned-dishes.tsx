"use client";

import { useState } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { CookingPot, X } from "lucide-react";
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
import { fromDateKey, toDateKey } from "@/lib/dates";
import type { FoodIndex } from "@/lib/foods/all-foods";
import { shortName } from "@/lib/household/types";
import { parseNumber, round2 } from "@/lib/numbers";
import { freeStock, plannedDishes, reserveActions } from "@/lib/pantry/reserve";
import { planStock, recipeNeeds } from "@/lib/pantry/stock";
import { recipeFacts } from "@/lib/recipes/calc";
import { shoppingActions } from "@/lib/shopping/actions";
import type { AppData } from "@/lib/store/data";

const MAX_SERVINGS = 100;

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
      <Dialog open={planning} onOpenChange={setPlanning}>
        <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{t("plan")}</DialogTitle>
            <DialogDescription>{t("hint")}</DialogDescription>
          </DialogHeader>
          <PlanForm data={data} foods={foods} onClose={() => setPlanning(false)} />
        </DialogContent>
      </Dialog>
    </section>
  );
}

const show = (v: number) => String(v).replace(".", ",");

function PlanForm({ data, foods, onClose }: Props & { onClose: () => void }) {
  const t = useTranslations("reserve");
  const recipes = [...data.recipes].sort((a, b) => a.name.localeCompare(b.name));
  const [recipeId, setRecipeId] = useState(recipes[0].id);
  const [servings, setServings] = useState(show(recipes[0].servings));
  const [date, setDate] = useState(() => toDateKey(new Date()));
  const [toBuy, setToBuy] = useState(true);

  const recipe = recipes.find((r) => r.id === recipeId) ?? recipes[0];
  const wanted = parseNumber(servings);
  const valid = wanted !== null && wanted > 0 && wanted <= MAX_SERVINGS;
  const facts = recipeFacts(recipe, foods);
  const stock = freeStock(data);
  const lines = (valid && facts.grams > 0 ? recipeNeeds(recipe, facts.grams, facts.servingGrams * wanted) : []).map(
    (need) => {
      const food = foods.get(need.foodId);
      const plan = food ? planStock(food, need.grams, stock, foods) : null;
      // The stock may be of the dry product when the recipe has the cooked one.
      const grams = plan?.grams ?? need.grams;
      const taken = Math.min(plan?.item.gramsLeft ?? 0, grams);
      return {
        foodId: plan?.item.foodId ?? need.foodId,
        name: food?.name ?? t("unknownFood"),
        itemId: plan?.item.id ?? null,
        grams,
        taken,
        missing: round2(grams - taken),
      };
    },
  );
  const missing = lines.filter((l) => l.missing >= 1);
  const uses = lines.flatMap((l) => (l.itemId && l.taken > 0 ? [{ itemId: l.itemId, grams: l.taken }] : []));
  const buying = toBuy && missing.length > 0;

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (uses.length > 0) reserveActions.reserve(uses, { recipeId: recipe.id, label: recipe.name, plannedFor: date });
    if (buying) for (const l of missing) shoppingActions.addMissing(l.foodId, Math.ceil(l.missing));
    onClose();
  }

  return (
    <form className="grid min-w-0 gap-4" onSubmit={handleSubmit}>
      <div className="grid gap-2">
        <Label htmlFor="plan-recipe">{t("recipe")}</Label>
        <NativeSelect
          id="plan-recipe"
          value={recipe.id}
          onChange={(e) => {
            setRecipeId(e.target.value);
            setServings(show(recipes.find((r) => r.id === e.target.value)!.servings));
          }}
        >
          {recipes.map((r) => (
            <option key={r.id} value={r.id}>
              {r.name}
            </option>
          ))}
        </NativeSelect>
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
          <li key={l.name + l.foodId} className="flex justify-between gap-3 py-1.5">
            <span className="min-w-0 break-words">{l.name}</span>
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
          <input
            type="checkbox"
            className="accent-primary size-4 shrink-0"
            checked={toBuy}
            onChange={(e) => setToBuy(e.target.checked)}
          />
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
