"use client";

import { useFormatter, useTranslations } from "next-intl";
import { AddEntryDialog } from "@/components/diary/add-entry-dialog";
import { AppDialog } from "@/components/layout/app-dialog";
import { AmountStep, type QuickAmount } from "@/components/scanner/amount-step";
import { changeAmount, changeTotals, entryPer100, stockDifference } from "@/lib/diary/edit";
import type { DiaryEntry } from "@/lib/diary/types";
import type { FoodIndex } from "@/lib/foods/all-foods";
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
  const tr = useTranslations("recipes");
  const format = useFormatter();
  const recipe = findRecipe(data, entry.recipeId);
  const facts = recipe && recipeFacts(recipe, foods);
  const food = entry.foodId ? foods.get(entry.foodId) : undefined;
  const per100 = entryPer100(entry, facts?.per100 ?? food ?? null);

  const n = (grams: number) => format.number(grams, { maximumFractionDigits: 0 });
  const parts: QuickAmount[] = [
    { label: te("half", { grams: n(entry.grams) }), grams: entry.grams / 2 },
    { label: te("quarter", { grams: n(entry.grams) }), grams: entry.grams / 4 },
  ];
  const servings: QuickAmount[] =
    facts && facts.servingGrams > 0
      ? [1, 2].map((count) => ({
          label: tr("servingsQuick", { n: count, grams: Math.round(facts.servingGrams * count) }),
          grams: facts.servingGrams * count,
        }))
      : [];

  return (
    <AppDialog open onClose={onClose} title={te("title")} hint={te("hint")} hintHidden>
      <AmountStep
        food={{
          ...food,
          name: entry.note ?? t("quickEntry"),
          ...per100,
          state: entry.state ?? null,
          // A whole package was written down: its half is among the parts already.
          packageGrams: food?.packageGrams === entry.grams ? null : food?.packageGrams,
        }}
        initialGrams={entry.grams}
        quick={[...parts, ...servings]}
        submitLabel={t("save")}
        backLabel={t("cancel")}
        onBack={onClose}
        extra={(grams) => <StockNote entry={entry} grams={grams} foods={foods} data={data} />}
        onSave={(grams) => {
          if (grams !== entry.grams) changeAmount(entry.id, grams, per100, foods);
          onClose();
        }}
      />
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
