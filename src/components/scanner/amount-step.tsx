"use client";

import { useState } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { Food, FoodInput } from "@/lib/foods/types";
import { parseNumber } from "@/lib/numbers";
import { macrosForGrams } from "@/lib/nutrition";

const MAX_GRAMS = 10_000;

type Props = {
  food: FoodInput;
  onSave: (grams: number) => void;
  onEdit: () => void;
  backLabel: string;
  onBack: () => void;
  /** The same food weighed raw, dry or cooked, to switch between. */
  variants?: Food[];
  onVariant?: (food: Food) => void;
};

export function AmountStep({ food, onSave, onEdit, backLabel, onBack, variants = [], onVariant }: Props) {
  const t = useTranslations("scanner");
  const td = useTranslations("diary");
  const tf = useTranslations("food");
  const format = useFormatter();
  const [value, setValue] = useState("");
  const [invalid, setInvalid] = useState(false);

  const grams = parseNumber(value);
  const valid = grams !== null && grams > 0 && grams <= MAX_GRAMS;
  const total = (m: { kcal: number; protein: number; fat: number; carbs: number }, digits: number) => {
    const n = (v: number) => format.number(v, { maximumFractionDigits: digits });
    return td("mealTotal", { kcal: n(m.kcal), protein: n(m.protein), fat: n(m.fat), carbs: n(m.carbs) });
  };

  const pick = (g: number) => {
    setValue(String(g).replace(".", ","));
    setInvalid(false);
  };

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (valid) onSave(grams);
    else setInvalid(true);
  }

  return (
    <form onSubmit={handleSubmit} className="grid min-w-0 gap-4">
      <div className="grid gap-1 text-sm">
        <p className="text-base font-medium break-words">{food.name}</p>
        {food.brand && <p className="text-muted-foreground break-words">{food.brand}</p>}
        <p className="tabular-nums">
          {t("per100")}: {total(food, 1)}
        </p>
        <div className="flex flex-wrap items-center gap-x-4">
          {food.source === "off" && food.sourceRef && (
            <a
              href={`https://world.openfoodfacts.org/product/${food.sourceRef}`}
              target="_blank"
              rel="noreferrer"
              className="text-muted-foreground text-xs underline underline-offset-4"
            >
              {t("source")}
            </a>
          )}
          {food.source === "usda" && <span className="text-muted-foreground text-xs">{t("sourceUsda")}</span>}
          <Button type="button" variant="link" size="sm" className="px-0" onClick={onEdit}>
            {t("edit")}
          </Button>
        </div>
      </div>

      {onVariant && variants.length > 1 && (
        <div role="group" aria-label={tf("state")} className="flex flex-wrap gap-2">
          {variants.map((v) => (
            <Button
              key={v.id}
              type="button"
              size="sm"
              variant={v.state === food.state ? "default" : "outline"}
              aria-pressed={v.state === food.state}
              onClick={() => onVariant(v)}
            >
              {v.state && tf(`states.${v.state}`)}
            </Button>
          ))}
        </div>
      )}

      <div className="grid gap-2">
        <Label htmlFor="food-amount">{food.state ? tf(`amount.${food.state}`) : t("amount")}</Label>
        <Input
          id="food-amount"
          autoFocus
          inputMode="decimal"
          autoComplete="off"
          value={value}
          onChange={(e) => {
            setValue(e.target.value);
            setInvalid(false);
          }}
          aria-invalid={invalid || undefined}
        />
        {food.packageGrams !== null && (
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="outline" size="sm" onClick={() => pick(food.packageGrams!)}>
              {t("wholePackage", { grams: food.packageGrams })}
            </Button>
            <Button type="button" variant="outline" size="sm" onClick={() => pick(food.packageGrams! / 2)}>
              {t("halfPackage", { grams: food.packageGrams / 2 })}
            </Button>
          </div>
        )}
        <p className="min-h-5 text-sm font-medium tabular-nums" aria-live="polite">
          {valid && total(macrosForGrams(food, grams), 0)}
        </p>
        {invalid && (
          <p className="text-destructive text-sm" role="alert">
            {t("amountRequired")}
          </p>
        )}
      </div>

      <DialogFooter>
        <Button type="button" variant="outline" onClick={onBack}>
          {backLabel}
        </Button>
        <Button type="submit">{t("addToDiary")}</Button>
      </DialogFooter>
    </form>
  );
}
