"use client";

import { useState } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { isDish } from "@/lib/foods/kinds";
import type { Food, FoodInput } from "@/lib/foods/types";
import { parseNumber, round2 } from "@/lib/numbers";
import { macrosForGrams, type Macros } from "@/lib/nutrition";

const MAX_GRAMS = 10_000;
const show = (grams: number) => String(round2(grams)).replace(".", ",");

export type QuickAmount = { label: string; grams: number };

/** A food that was found and now needs an amount. What the amount is for depends on the screen. */
export type AmountContext = {
  food: FoodInput;
  /** The food with its id. A product found by barcode is saved only when it is actually used. */
  resolve: () => Food;
  backLabel: string;
  onBack: () => void;
  onEdit: () => void;
  variants?: Food[];
  onVariant?: (food: Food) => void;
};

type Props = {
  food: Pick<FoodInput, "name"> & Macros & Partial<FoodInput>;
  onSave: (grams: number) => void;
  onEdit?: () => void;
  backLabel: string;
  onBack: () => void;
  submitLabel: string;
  /** Replaces the usual question, which depends on the state of the food. */
  amountLabel?: string;
  /** Buttons that fill in the amount, before those for a piece and a package. */
  quick?: QuickAmount[];
  /** More controls under the amount. grams = null while the amount is not valid. */
  extra?: (grams: number | null) => React.ReactNode;
  /** The same food weighed raw, dry or cooked, to switch between. */
  variants?: Food[];
  onVariant?: (food: Food) => void;
};

export function AmountStep({
  food,
  onSave,
  onEdit,
  backLabel,
  onBack,
  submitLabel,
  amountLabel,
  quick = [],
  extra,
  variants = [],
  onVariant,
}: Props) {
  const t = useTranslations("scanner");
  const td = useTranslations("diary");
  const tr = useTranslations("recipes");
  const tf = useTranslations("food");
  const format = useFormatter();
  const dish = isDish(food);
  // A cooked dish is eaten by servings.
  const [value, setValue] = useState(dish && food.pieceGrams ? show(food.pieceGrams) : "");
  const [invalid, setInvalid] = useState(false);

  const grams = parseNumber(value);
  const valid = grams !== null && grams > 0 && grams <= MAX_GRAMS;
  const total = (m: Macros, digits: number) => {
    const n = (v: number) => format.number(v, { maximumFractionDigits: digits });
    return td("mealTotal", { kcal: n(m.kcal), protein: n(m.protein), fat: n(m.fat), carbs: n(m.carbs) });
  };

  const { pieceGrams, packageGrams } = food;
  const picks: QuickAmount[] = [
    ...quick,
    ...(pieceGrams ? [1, 2].map((n) => ({ label: dish
              ? tr("servingsQuick", { n, grams: Math.round(pieceGrams * n) })
              : t("pieces", { n, grams: pieceGrams * n }), grams: pieceGrams * n })) : []),
    ...(packageGrams
      ? [
          { label: t("wholePackage", { grams: packageGrams }), grams: packageGrams },
          { label: t("halfPackage", { grams: packageGrams / 2 }), grams: packageGrams / 2 },
        ]
      : []),
  ];

  const pick = (g: number) => {
    setValue(show(g));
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
          {onEdit && !dish && (
            <Button type="button" variant="link" size="sm" className="px-0" onClick={onEdit}>
              {t("edit")}
            </Button>
          )}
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
        <Label htmlFor="food-amount">
          {amountLabel ?? (food.state ? tf(`amount.${food.state}`) : t("amount"))}
        </Label>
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
        {picks.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {picks.map((p) => (
              <Button key={p.label} type="button" variant="outline" size="sm" onClick={() => pick(p.grams)}>
                {p.label}
              </Button>
            ))}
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

      {extra?.(valid ? grams : null)}

      <DialogFooter>
        <Button type="button" variant="outline" onClick={onBack}>
          {backLabel}
        </Button>
        <Button type="submit">{submitLabel}</Button>
      </DialogFooter>
    </form>
  );
}
