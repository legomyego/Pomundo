"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { FoodName } from "@/components/diary/food-name";
import { readGrams } from "@/components/pantry/home-stock";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { FormError } from "@/components/ui/form-error";
import { Input } from "@/components/ui/input";
import type { FoodIndex } from "@/lib/foods/all-foods";
import { formatInput } from "@/lib/numbers";
import { pantryActions } from "@/lib/pantry/actions";
import type { HomeRow } from "@/lib/pantry/at-home";

type Props = {
  rows: HomeRow[];
  /** Everything is ticked from the start. */
  initial?: boolean;
  foods: FoodIndex;
  backLabel: string;
  onBack: () => void;
  submitLabel: string;
  onDone: () => void;
};

/** One question for many foods: which of them are at home, and how much. */
export function HomeChecklist({ rows, initial = false, foods, backLabel, onBack, submitLabel, onDone }: Props) {
  const t = useTranslations("home");
  const [checked, setChecked] = useState<ReadonlySet<string>>(() => new Set(initial ? rows.map((r) => r.food.id) : []));
  const [typed, setTyped] = useState<Record<string, string>>({});
  const [invalid, setInvalid] = useState(false);

  const text = ({ food, grams }: HomeRow) => typed[food.id] ?? formatInput(grams);
  const all = rows.every((r) => checked.has(r.food.id));

  function toggle(id: string, on: boolean) {
    const next = new Set(checked);
    if (on) next.add(id);
    else next.delete(id);
    setChecked(next);
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const found = rows.filter((r) => checked.has(r.food.id)).map((r) => ({ food: r.food, grams: readGrams(text(r)) }));
    const ready = found.flatMap(({ food, grams }) => (grams === null ? [] : [{ food, grams }]));
    if (ready.length < found.length) {
      setInvalid(true);
      return;
    }
    if (ready.length > 0) pantryActions.have(ready, foods);
    onDone();
  }

  return (
    <form onSubmit={handleSubmit} className="grid min-w-0 gap-4">
      {rows.length > 1 && (
        <Button
          type="button"
          variant="outline"
          onClick={() => setChecked(new Set(all ? [] : rows.map((r) => r.food.id)))}
        >
          {t(all ? "none" : "all")}
        </Button>
      )}
      <ul className="divide-y">
        {rows.map((row) => {
          const { food } = row;
          const on = checked.has(food.id);
          return (
            <li key={food.id} className="flex min-h-14 items-center gap-3 py-2">
              <label className="flex min-w-0 flex-1 items-start gap-2 text-sm">
                <Checkbox checked={on} onCheckedChange={(on) => toggle(food.id, on)} />
                <span className="min-w-0 break-words">
                  <FoodName name={food.name} state={food.state} />
                </span>
              </label>
              {on && (
                <span className="flex shrink-0 items-center gap-1 text-sm">
                  <Input
                    inputMode="decimal"
                    autoComplete="off"
                    className="w-20 text-right"
                    aria-label={t("gramsOf", { name: food.name })}
                    aria-invalid={(invalid && readGrams(text(row)) === null) || undefined}
                    value={text(row)}
                    onChange={(e) => setTyped({ ...typed, [food.id]: e.target.value })}
                  />
                  {t("g")}
                </span>
              )}
            </li>
          );
        })}
      </ul>
      {invalid && <FormError>{t("invalid")}</FormError>}
      <div className="flex gap-2">
        <Button type="button" variant="outline" className="flex-1" onClick={onBack}>
          {backLabel}
        </Button>
        <Button type="submit" className="flex-1">
          {submitLabel}
        </Button>
      </div>
    </form>
  );
}
