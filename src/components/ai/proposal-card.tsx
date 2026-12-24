"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Check, X } from "lucide-react";
import { useMacroLine } from "@/components/diary/macro-line";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/select";
import type { Proposal } from "@/lib/ai/proposal";
import { toDateKey } from "@/lib/dates";
import { addDish } from "@/lib/diary/add-dish";
import { diaryActions } from "@/lib/diary/local-store";
import type { MealSlot } from "@/lib/diary/types";
import type { FoodIndex } from "@/lib/foods/all-foods";
import { parseNumber } from "@/lib/numbers";
import { macrosForGrams, sumMacros } from "@/lib/nutrition";
import type { AppData } from "@/lib/store/data";
import { cn } from "@/lib/utils";

type Props = {
  proposal: Proposal;
  addedIds: string[] | null;
  data: AppData;
  foods: FoodIndex;
  mealName: (meal: MealSlot) => string;
  onChange: (addedIds: string[] | null) => void;
};

const MAX_GRAMS = 10_000;

/** What the AI proposes to add. Only the button writes it to the diary. */
export function ProposalCard({ proposal, addedIds, data, foods, mealName, onChange }: Props) {
  const t = useTranslations("ai");
  const td = useTranslations("diary");
  const tf = useTranslations("food");
  const line = useMacroLine();
  const [rows, setRows] = useState(() =>
    proposal.items.map((item, key) => ({ key, item, grams: String(item.grams).replace(".", ",") })),
  );
  const [mealId, setMealId] = useState(() => {
    const today = toDateKey(new Date());
    const eatenIn = new Set(data.entries.filter((e) => e.date === today).map((e) => e.mealId));
    const wanted = data.meals.find((m) => m.id === proposal.mealId);
    return (wanted ?? data.meals.find((m) => !eatenIn.has(m.id)) ?? data.meals.at(-1))?.id ?? "";
  });

  const parsed = rows.map(({ item, grams }) => {
    const g = parseNumber(grams);
    return { item, grams: g && g > 0 && g <= MAX_GRAMS ? g : null };
  });
  const valid = parsed.length > 0 && parsed.every((r) => r.grams !== null);

  function add() {
    const date = toDateKey(new Date());
    onChange(
      parsed.map(({ item, grams }) => {
        const macros = macrosForGrams(item.per100, grams!);
        const food = item.foodId ? foods.get(item.foodId) : undefined;
        const recipe = data.recipes.find((r) => r.id === item.recipeId);
        return food || recipe
          ? addDish({ date, mealId, name: item.name, food: food ?? null, recipe: recipe ?? null, grams: grams!, macros }, foods)
          : // Not a food of the app: only the total is written down, with the weight in the name.
            diaryActions.addEntry({ ...macros, date, mealId, note: t("estimatedNote", { name: item.name, grams: grams! }) });
      }),
    );
  }

  // The entries may have been deleted in the diary since then.
  const added = addedIds !== null && data.entries.some((e) => addedIds.includes(e.id));
  if (added) {
    return (
      <div className="flex items-center justify-between gap-3 rounded-lg border p-3 text-sm">
        <span className="flex min-w-0 items-center gap-2" role="status">
          <Check className="text-primary size-4 shrink-0" />
          {t("added")}
        </span>
        <Button
          variant="outline"
          size="sm"
          onClick={() => {
            diaryActions.deleteEntries(addedIds);
            onChange(null);
          }}
        >
          {t("undo")}
        </Button>
      </div>
    );
  }
  if (rows.length === 0) return null;

  return (
    <div className="grid gap-3 rounded-lg border p-3">
      <ul className="grid gap-3">
        {rows.map(({ key, item, grams }, i) => {
          const food = item.foodId ? foods.get(item.foodId) : undefined;
          const isKnown = food !== undefined || item.recipeId !== undefined;
          const amount = parsed[i].grams;
          return (
            <li key={key} className="grid gap-1 text-sm">
              <div className="flex items-center gap-2">
                <span className="min-w-0 flex-1 break-words">
                  {item.name}
                  {food?.state && <span className="text-muted-foreground"> · {tf(`stateWeight.${food.state}`)}</span>}
                </span>
                <Input
                  className="w-20 text-right"
                  inputMode="decimal"
                  autoComplete="off"
                  aria-label={t("gramsOf", { name: item.name })}
                  aria-invalid={amount === null}
                  value={grams}
                  onChange={(e) =>
                    setRows((all) => all.map((r) => (r.key === key ? { ...r, grams: e.target.value } : r)))
                  }
                />
                <span aria-hidden>{td("grams")}</span>
                <Button
                  variant="ghost"
                  size="icon"
                  className="-mr-2"
                  aria-label={t("removeItem", { name: item.name })}
                  onClick={() => setRows((all) => all.filter((r) => r.key !== key))}
                >
                  <X />
                </Button>
              </div>
              <p className={cn("text-xs tabular-nums", isKnown && "text-muted-foreground")}>
                {amount !== null && line(macrosForGrams(item.per100, amount))}
                {!isKnown && <span className="block">{t("estimated")}</span>}
              </p>
            </li>
          );
        })}
      </ul>
      {rows.length > 1 && valid && (
        <p className="border-t pt-2 text-sm tabular-nums">
          {t("total")}: {line(sumMacros(parsed.map((r) => macrosForGrams(r.item.per100, r.grams!))))}
        </p>
      )}
      <div className="flex gap-2">
        <NativeSelect aria-label={t("meal")} value={mealId} onChange={(e) => setMealId(e.target.value)}>
          {data.meals.map((m) => (
            <option key={m.id} value={m.id}>
              {mealName(m)}
            </option>
          ))}
        </NativeSelect>
        <Button className="shrink-0" disabled={!valid || !mealId} onClick={add}>
          {t("add")}
        </Button>
      </div>
    </div>
  );
}
