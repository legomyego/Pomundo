"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { FOOD_STATES, type FoodDraft, type FoodInput, type FoodState } from "@/lib/foods/types";
import { parseNumber } from "@/lib/numbers";

const NUTRIENTS = [
  { key: "kcal", label: "calories", unit: "kcal" },
  { key: "protein", label: "protein", unit: "grams" },
  { key: "fat", label: "fat", unit: "grams" },
  { key: "carbs", label: "carbs", unit: "grams" },
] as const;

type Nutrient = (typeof NUTRIENTS)[number]["key"];

const show = (v: number | null) => (v === null ? "" : String(v).replace(".", ","));

type Props = {
  draft: FoodDraft;
  onSave: (food: FoodInput) => void;
  onBack: () => void;
};

/** Product details per 100 g, typed from the package. */
export function FoodForm({ draft, onSave, onBack }: Props) {
  const t = useTranslations("scanner");
  const td = useTranslations("diary");
  const tf = useTranslations("food");
  const [name, setName] = useState(draft.name ?? "");
  const [brand, setBrand] = useState(draft.brand ?? "");
  const [packageGrams, setPackageGrams] = useState(show(draft.packageGrams));
  const [pieceGrams, setPieceGrams] = useState(show(draft.pieceGrams ?? null));
  const [values, setValues] = useState<Record<Nutrient, string>>({
    kcal: show(draft.kcal),
    protein: show(draft.protein),
    fat: show(draft.fat),
    carbs: show(draft.carbs),
  });
  const [state, setState] = useState<FoodState | null>(draft.state ?? null);
  const [invalid, setInvalid] = useState(false);

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    // Empty becomes NaN here: an unknown value must not be saved as 0.
    const [kcal, protein, fat, carbs] = NUTRIENTS.map(({ key }) => parseNumber(values[key]) ?? NaN);
    const pack = parseNumber(packageGrams);
    const piece = parseNumber(pieceGrams);
    // Labels are rounded, so the sum may go slightly over 100 g.
    if (!name.trim() || !(kcal <= 900) || !(protein + fat + carbs <= 101) || Number.isNaN(pack) || Number.isNaN(piece)) {
      setInvalid(true);
      return;
    }
    onSave({
      ...draft,
      name: name.trim(),
      brand: brand.trim() || null,
      packageGrams: pack || null,
      pieceGrams: piece || null,
      state,
      kcal,
      protein,
      fat,
      carbs,
      source: "user",
    });
  }

  return (
    <form onSubmit={handleSubmit} className="grid min-w-0 gap-4">
      <div className="grid gap-2">
        <Label htmlFor="food-name">{t("name")}</Label>
        <Input id="food-name" value={name} onChange={(e) => setName(e.target.value)} autoComplete="off" />
      </div>

      <div className="grid gap-2">
        <Label htmlFor="food-brand">{t("brand")}</Label>
        <Input id="food-brand" value={brand} onChange={(e) => setBrand(e.target.value)} autoComplete="off" />
      </div>

      <div className="grid grid-cols-2 items-end gap-3">
        <div className="grid gap-2">
          <Label htmlFor="food-package">{t("packageGrams")}</Label>
          <Input
            id="food-package"
            inputMode="decimal"
            value={packageGrams}
            onChange={(e) => setPackageGrams(e.target.value)}
            autoComplete="off"
          />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="food-piece">{t("pieceGrams")}</Label>
          <Input
            id="food-piece"
            inputMode="decimal"
            value={pieceGrams}
            onChange={(e) => setPieceGrams(e.target.value)}
            autoComplete="off"
          />
        </div>
      </div>

      <fieldset>
        <legend className="mb-2 text-sm font-medium">{tf("state")}</legend>
        <div className="flex flex-wrap gap-2">
          {[null, ...FOOD_STATES].map((s) => (
            <Button
              key={s ?? "none"}
              type="button"
              size="sm"
              variant={s === state ? "default" : "outline"}
              aria-pressed={s === state}
              onClick={() => setState(s)}
            >
              {tf(`states.${s ?? "none"}`)}
            </Button>
          ))}
        </div>
      </fieldset>

      <fieldset className="grid grid-cols-2 gap-3">
        <legend className="text-muted-foreground mb-2 text-sm">{t("per100")}</legend>
        {NUTRIENTS.map(({ key, label, unit }) => (
          <div key={key} className="grid gap-2">
            <Label htmlFor={`food-${key}`}>
              {td(label)}, {td(unit)}
            </Label>
            <Input
              id={`food-${key}`}
              inputMode="decimal"
              value={values[key]}
              onChange={(e) => setValues((v) => ({ ...v, [key]: e.target.value }))}
              autoComplete="off"
            />
          </div>
        ))}
      </fieldset>

      {invalid && (
        <p className="text-destructive text-sm" role="alert">
          {t("formInvalid")}
        </p>
      )}

      <DialogFooter>
        <Button type="button" variant="outline" onClick={onBack}>
          {t("back")}
        </Button>
        <Button type="submit">{t("saveFood")}</Button>
      </DialogFooter>
    </form>
  );
}
