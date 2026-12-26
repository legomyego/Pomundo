"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { FoodName } from "@/components/diary/food-name";
import { readGrams, readPackage } from "@/components/pantry/home-stock";
import { PackageState } from "@/components/pantry/package-state";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { FormError } from "@/components/ui/form-error";
import { Input } from "@/components/ui/input";
import type { FoodIndex } from "@/lib/foods/all-foods";
import { formatInput } from "@/lib/numbers";
import { pantryActions } from "@/lib/pantry/actions";
import { homeGuess, type HomeRow } from "@/lib/pantry/at-home";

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

function withId(ids: ReadonlySet<string>, id: string, on: boolean): ReadonlySet<string> {
  const next = new Set(ids);
  if (on) next.add(id);
  else next.delete(id);
  return next;
}

/** One question for many foods: which of them are at home, and how much. */
export function HomeChecklist({ rows, initial = false, foods, backLabel, onBack, submitLabel, onDone }: Props) {
  const t = useTranslations("home");
  const [checked, setChecked] = useState<ReadonlySet<string>>(() => new Set(initial ? rows.map((r) => r.food.id) : []));
  const [typed, setTyped] = useState<Record<string, string>>({});
  const [typedPackage, setTypedPackage] = useState<Record<string, string>>({});
  const [opened, setOpened] = useState<ReadonlySet<string>>(new Set());
  const [invalid, setInvalid] = useState(false);

  const packageText = ({ food }: HomeRow) => typedPackage[food.id] ?? formatInput(food.packageGrams);

  function text(row: HomeRow): string {
    const { food, grams } = row;
    if (typed[food.id] !== undefined) return typed[food.id];
    if (opened.has(food.id)) return "";
    // The suggestion follows the package weight. Without one, grams are what the recipe takes.
    const packageGrams = readPackage(packageText(row)) || null;
    if (packageGrams === null || packageGrams === food.packageGrams) return formatInput(grams);
    return formatInput(homeGuess({ ...food, packageGrams }, food.packageGrams ? null : grams));
  }

  /** An opened package may be without an amount. */
  const isUnknown = (row: HomeRow) => opened.has(row.food.id) && text(row).trim() === "";
  const isWrong = (row: HomeRow) =>
    (!isUnknown(row) && readGrams(text(row)) === null) || Number.isNaN(readPackage(packageText(row)));
  const all = rows.every((r) => checked.has(r.food.id));

  function toggle(id: string, on: boolean) {
    setChecked(withId(checked, id, on));
  }

  function setPackageState(id: string, isOpened: boolean) {
    // The amount is suggested again.
    setTyped(Object.fromEntries(Object.entries(typed).filter(([key]) => key !== id)));
    setOpened(withId(opened, id, isOpened));
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const found = rows.filter((r) => checked.has(r.food.id));
    if (found.some(isWrong)) {
      setInvalid(true);
      return;
    }
    // null = an opened package, the rest is not known.
    const items = found.map((r) => ({
      food: r.food,
      grams: readGrams(text(r)),
      packageGrams: readPackage(packageText(r)),
    }));
    if (items.length > 0) pantryActions.have(items, foods);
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
            <li key={food.id} className="py-2">
              <div className="flex min-h-10 items-center gap-3">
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
                      placeholder={opened.has(food.id) ? "?" : undefined}
                      className="w-20 text-right"
                      aria-label={t("gramsOf", { name: food.name })}
                      aria-invalid={(invalid && !isUnknown(row) && readGrams(text(row)) === null) || undefined}
                      value={text(row)}
                      onChange={(e) => setTyped({ ...typed, [food.id]: e.target.value })}
                    />
                    {t("g")}
                  </span>
                )}
              </div>
              {on && (
                <div className="grid gap-2 pt-2 pl-6">
                  <PackageState opened={opened.has(food.id)} onChange={(next) => setPackageState(food.id, next)} />
                  <label className="text-muted-foreground flex items-center justify-between gap-3 text-xs">
                    {t("package")}
                    <span className="text-foreground flex shrink-0 items-center gap-1 text-sm">
                      <Input
                        inputMode="decimal"
                        autoComplete="off"
                        className="w-20 text-right"
                        aria-label={t("packageOf", { name: food.name })}
                        aria-invalid={(invalid && Number.isNaN(readPackage(packageText(row)))) || undefined}
                        value={packageText(row)}
                        onChange={(e) => setTypedPackage({ ...typedPackage, [food.id]: e.target.value })}
                      />
                      {t("g")}
                    </span>
                  </label>
                </div>
              )}
            </li>
          );
        })}
      </ul>
      {invalid && rows.some((r) => checked.has(r.food.id) && isWrong(r)) && <FormError>{t("invalid")}</FormError>}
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
