"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Check, Pencil, Replace, Trash2, X } from "lucide-react";
import { useHomeStock } from "@/components/pantry/home-stock";
import { AmountStep, type AmountContext } from "@/components/scanner/amount-step";
import { usePartAmount } from "@/components/suggest/amounts";
import { Button } from "@/components/ui/button";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { RowMenu } from "@/components/ui/row-menu";
import { MAX_PORTION_GRAMS } from "@/lib/max-amounts";
import { parseNumber } from "@/lib/numbers";
import type { Food } from "@/lib/foods/types";
import type { Missing } from "@/lib/planner/needs";
import { type DraftPart } from "@/lib/suggest/day";

export function FitButton({ onClick }: { onClick: () => void }) {
  const t = useTranslations("restDay");
  return (
    <Button type="button" variant="outline" className="h-auto min-h-10 whitespace-normal" onClick={onClick}>
      {t("fit")}
    </Button>
  );
}

/** grams = null: the app chooses them. */
export function PartFoodAmount({
  resolve,
  onSave,
  ...context
}: AmountContext & { onSave: (food: Food, grams: number | null) => void }) {
  const t = useTranslations("restDay");
  const home = useHomeStock(context.food, "whole");
  function save(grams: number | null) {
    if (!home.isReady(grams)) return;
    const food = resolve();
    home.save(food, grams);
    onSave(food, grams);
  }
  return (
    <AmountStep
      {...context}
      submitLabel={t("use")}
      onSave={save}
      extra={(grams) => (
        <>
          <FitButton onClick={() => save(null)} />
          {home.question(grams)}
        </>
      )}
    />
  );
}

export const sourceOf = ({ food, recipe }: DraftPart) => (recipe ? { recipe } : { food: food! });

type RowProps = {
  part: DraftPart;
  missing: Missing[];
  missingLine: (missing: Missing[]) => string;
  onGrams: (grams: number) => void;
  onReplace: () => void;
  onRemove: () => void;
};

export function PartRow({ part, missing, missingLine, onGrams, onReplace, onRemove }: RowProps) {
  const t = useTranslations("restDay");
  const td = useTranslations("diary");
  const tf = useTranslations("food");
  const amount = usePartAmount();
  /** null = the grams are not being changed. */
  const [typed, setTyped] = useState<string | null>(null);
  const name = (part.recipe ?? part.food)!.name;

  if (typed !== null) {
    const grams = parseNumber(typed);
    const valid = grams !== null && grams > 0 && grams <= MAX_PORTION_GRAMS;
    return (
      <li>
        <form
          className="grid gap-1 py-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (!valid) return;
            onGrams(grams);
            setTyped(null);
          }}
        >
          <span className="text-sm break-words">{name}</span>
          <span className="flex items-center gap-1">
            <Input
              autoFocus
              inputMode="decimal"
              autoComplete="off"
              aria-label={t("gramsOf", { name })}
              aria-invalid={!valid || undefined}
              value={typed}
              onFocus={(e) => e.currentTarget.select()}
              onChange={(e) => setTyped(e.target.value)}
            />
            <Button type="submit" variant="ghost" size="icon" aria-label={t("saveGrams")}>
              <Check />
            </Button>
            <Button type="button" variant="ghost" size="icon" aria-label={td("cancel")} onClick={() => setTyped(null)}>
              <X />
            </Button>
          </span>
        </form>
      </li>
    );
  }

  return (
    <li>
      <RowMenu
        items={
          <>
            <DropdownMenuItem onSelect={() => setTyped(String(Math.round(part.grams)))}>
              <Pencil />
              {t("grams")}
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={onReplace}>
              <Replace />
              {t("replace")}
            </DropdownMenuItem>
            <DropdownMenuItem variant="destructive" onSelect={onRemove}>
              <Trash2 />
              {t("remove")}
            </DropdownMenuItem>
          </>
        }
      >
        <span className="min-w-0 flex-1">
          <span className="line-clamp-2 break-words">{name}</span>
          {(part.food?.state || missing.length > 0) && (
            <span className="text-muted-foreground block text-xs tabular-nums">
              {[
                part.food?.state && tf(`stateWeight.${part.food.state}`),
                missing.length > 0 &&
                  (part.recipe
                    ? t("buyFoods", { foods: missingLine(missing) })
                    : t("buyMore", { grams: Math.ceil(missing[0].grams) })),
              ]
                .filter(Boolean)
                .join(" · ")}
            </span>
          )}
        </span>
        <span className="shrink-0 text-right tabular-nums">
          <span className="block">{amount(part)}</span>
          <span className="text-muted-foreground block text-xs">
            {Math.round(part.macros.kcal)} {td("kcal")}
          </span>
        </span>
      </RowMenu>
    </li>
  );
}
