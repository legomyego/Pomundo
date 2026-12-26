"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { AddEntryDialog } from "@/components/diary/add-entry-dialog";
import { useMacroLine } from "@/components/diary/macro-line";
import { AppDialog } from "@/components/layout/app-dialog";
import { Button } from "@/components/ui/button";
import { DialogFooter } from "@/components/ui/dialog";
import { FormError } from "@/components/ui/form-error";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { changeAmount, changeTotals, entryPer100, stockDifference } from "@/lib/diary/edit";
import type { DiaryEntry } from "@/lib/diary/types";
import type { FoodIndex } from "@/lib/foods/all-foods";
import { MAX_PORTION_GRAMS } from "@/lib/max-amounts";
import { formatInput, parseNumber } from "@/lib/numbers";
import { macrosForGrams } from "@/lib/nutrition";
import { recipeFacts } from "@/lib/recipes/calc";
import { findRecipe } from "@/lib/recipes/find";
import type { AppData } from "@/lib/store/data";

type Props = { entry: DiaryEntry; data: AppData; foods: FoodIndex; mealName: string; onClose: () => void };

/** Corrects an entry of the diary: the amount, or the totals if there is no weight. */
export function EditEntryDialog({ entry, mealName, ...props }: Props) {
  const { grams } = entry;
  if (grams) return <AmountDialog entry={{ ...entry, grams }} {...props} />;
  return (
    <AddEntryDialog
      open
      entry={entry}
      onOpenChange={(open) => !open && props.onClose()}
      mealName={mealName}
      onSave={(totals) => changeTotals(entry.id, totals)}
    />
  );
}

type AmountProps = Omit<Props, "entry" | "mealName"> & { entry: DiaryEntry & { grams: number } };

function AmountDialog({ entry, data, foods, onClose }: AmountProps) {
  const t = useTranslations("diary");
  const te = useTranslations("editEntry");
  const ts = useTranslations("scanner");
  const tf = useTranslations("food");
  const total = useMacroLine();
  const [value, setValue] = useState(formatInput(entry.grams));
  const [invalid, setInvalid] = useState(false);

  const recipe = findRecipe(data, entry.recipeId);
  const facts = recipe && recipeFacts(recipe, foods);
  const food = entry.foodId ? foods.get(entry.foodId) : undefined;
  const per100 = entryPer100(entry, facts?.per100 ?? food ?? null);
  // The whole dish or package. If that is not known, or more was eaten, what is written down.
  const whole = Math.max(facts?.grams ?? food?.packageGrams ?? 0, entry.grams);

  const grams = parseNumber(value);
  const valid = grams !== null && grams > 0 && grams <= MAX_PORTION_GRAMS;

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!valid) return setInvalid(true);
    if (grams !== entry.grams) changeAmount(entry.id, grams, per100, foods);
    onClose();
  }

  return (
    <AppDialog open onClose={onClose} title={entry.note ?? t("quickEntry")} hint={te("amount")} hintHidden>
      <form onSubmit={handleSubmit} className="grid min-w-0 gap-4">
        <div className="grid gap-2">
          <Label htmlFor="entry-amount">{entry.state ? tf(`amount.${entry.state}`) : ts("amount")}</Label>
          <div className="flex items-center gap-3">
            <Input
              id="entry-amount"
              autoFocus
              inputMode="decimal"
              autoComplete="off"
              className="w-28"
              value={value}
              onFocus={(e) => e.currentTarget.select()}
              onChange={(e) => {
                setValue(e.target.value);
                setInvalid(false);
              }}
              aria-invalid={invalid || undefined}
              aria-describedby="entry-whole"
            />
            <span id="entry-whole" className="text-muted-foreground tabular-nums">
              {te("of", { grams: Math.round(whole) })}
            </span>
          </div>
          <p className="min-h-5 text-sm font-medium tabular-nums" aria-live="polite">
            {valid && total(macrosForGrams(per100, grams), 0)}
          </p>
          {invalid && <FormError>{ts("amountRequired")}</FormError>}
        </div>

        <StockNote entry={entry} grams={valid ? grams : null} foods={foods} data={data} />

        <DialogFooter pinned>
          <Button type="button" variant="outline" onClick={onClose}>
            {t("cancel")}
          </Button>
          <Button type="submit">{t("save")}</Button>
        </DialogFooter>
      </form>
    </AppDialog>
  );
}

/** What the new amount changes in the stock. Nothing is shown if the entry was not written off it. */
function StockNote({ entry, grams, foods, data }: { grams: number | null } & Omit<AmountProps, "onClose">) {
  const t = useTranslations("editEntry");
  const ts = useTranslations("stock");
  const difference = grams === null ? [] : stockDifference(entry, grams, foods);
  return [
    { label: t("goesBack"), uses: difference.filter((u) => u.grams < 0) },
    { label: t("takesMore"), uses: difference.filter((u) => u.grams > 0) },
  ].map(
    ({ label, uses }) =>
      uses.length > 0 && (
        <div key={label} className="text-sm">
          <p>{label}</p>
          <ul className="text-muted-foreground text-xs tabular-nums">
            {uses.map((u) => {
              const item = data.pantry.find((i) => i.id === u.itemId);
              const name = (item && foods.get(item.foodId)?.name) ?? "";
              return <li key={u.itemId}>{ts("line", { food: name, grams: Math.round(Math.abs(u.grams)) })}</li>;
            })}
          </ul>
        </div>
      ),
  );
}
