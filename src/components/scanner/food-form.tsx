"use client";

import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { DraftNote } from "@/components/layout/draft-note";
import { FoodFinder, type FoodFacts } from "@/components/scanner/food-finder";
import { LabelReader } from "@/components/scanner/label-reader";
import { Button } from "@/components/ui/button";
import { DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { kcalMismatch } from "@/lib/ai/label";
import type { LabelFacts } from "@/lib/ai/types";
import { useDraft } from "@/lib/drafts";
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

type Fields = {
  name: string;
  brand: string;
  packageGrams: string;
  pieceGrams: string;
  values: Record<Nutrient, string>;
  state: FoodState | null;
  /** What the AI read from the label. Its sugar and salt have no fields of their own. */
  label: LabelFacts | null;
  /** The food whose КБЖУ were taken because the package has none. */
  similar: FoodFacts | null;
};

const toFields = (food: FoodDraft): Fields => ({
  name: food.name ?? "",
  brand: food.brand ?? "",
  packageGrams: show(food.packageGrams),
  pieceGrams: show(food.pieceGrams ?? null),
  values: { kcal: show(food.kcal), protein: show(food.protein), fat: show(food.fat), carbs: show(food.carbs) },
  state: food.state ?? null,
  label: null,
  similar: null,
});

/** The same product opened again finds what was typed: by its id, its barcode or the name it was searched by. */
const draftKey = (food: FoodDraft) =>
  `food/${"id" in food ? String(food.id) : (food.barcode ?? `name:${food.name?.trim().toLowerCase() ?? ""}`)}`;

type Props = {
  draft: FoodDraft;
  onSave: (food: FoodInput) => void;
  onBack: () => void;
};

/** Product details per 100 g, typed from the package or read from a photo of the label. */
export function FoodForm({ draft, onSave, onBack }: Props) {
  const t = useTranslations("scanner");
  const td = useTranslations("diary");
  const tf = useTranslations("food");
  // The dialog closes with a touch beside it, so what was typed has to outlive it.
  const typed = useDraft(draftKey(draft), toFields(draft));
  const { name, brand, packageGrams, pieceGrams, values, state, label, similar } = typed.value;
  const edit = (patch: Partial<Fields>) => typed.set((fields) => ({ ...fields, ...patch }));
  const [invalid, setInvalid] = useState(false);

  function fillFromSimilar(facts: FoodFacts) {
    setInvalid(false);
    typed.set((f) => ({
      ...f,
      similar: facts,
      label: null,
      name: f.name.trim() ? f.name : facts.name,
      values: { kcal: show(facts.kcal), protein: show(facts.protein), fat: show(facts.fat), carbs: show(facts.carbs) },
      state: facts.state ?? f.state,
      pieceGrams: f.pieceGrams || show(facts.pieceGrams ?? null),
    }));
  }

  function fillFromLabel(facts: LabelFacts) {
    setInvalid(false);
    typed.set((f) => {
      const next = { ...f.values };
      // What could not be read stays as it was.
      for (const { key } of NUTRIENTS) if (facts[key] !== null) next[key] = show(facts[key]);
      return { ...f, label: facts, similar: null, name: f.name || (facts.name ?? ""), values: next };
    });
  }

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
    typed.clear();
    onSave({
      ...draft,
      fiber: similar ? similar.fiber : draft.fiber,
      sugar: similar ? similar.sugar : (label?.sugar ?? draft.sugar),
      salt: similar ? similar.salt : (label?.salt ?? draft.salt),
      name: name.trim(),
      brand: brand.trim() || null,
      packageGrams: pack || null,
      pieceGrams: piece || null,
      state,
      kcal,
      protein,
      fat,
      carbs,
      // Numbers changed by hand are the user's own.
      source: similar?.source === "usda" && NUTRIENTS.every(({ key }) => values[key] === show(similar[key])) ? "usda" : "user",
    });
  }

  return (
    <form onSubmit={handleSubmit} className="grid min-w-0 gap-4">
      {typed.restored && <DraftNote onReset={typed.reset} />}
      <LabelReader onRead={fillFromLabel} />

      <div className="grid gap-2">
        <Label htmlFor="food-name">{t("name")}</Label>
        <Input id="food-name" value={name} onChange={(e) => edit({ name: e.target.value })} autoComplete="off" />
      </div>

      <FoodFinder name={name} exceptId={"id" in draft ? String(draft.id) : null} onPick={fillFromSimilar} />

      <div className="grid gap-2">
        <Label htmlFor="food-brand">{t("brand")}</Label>
        <Input id="food-brand" value={brand} onChange={(e) => edit({ brand: e.target.value })} autoComplete="off" />
      </div>

      <div className="grid grid-cols-2 items-end gap-3">
        <div className="grid gap-2">
          <Label htmlFor="food-package">{t("packageGrams")}</Label>
          <Input
            id="food-package"
            inputMode="decimal"
            value={packageGrams}
            onChange={(e) => edit({ packageGrams: e.target.value })}
            autoComplete="off"
          />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="food-piece">{t("pieceGrams")}</Label>
          <Input
            id="food-piece"
            inputMode="decimal"
            value={pieceGrams}
            onChange={(e) => edit({ pieceGrams: e.target.value })}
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
              onClick={() => edit({ state: s })}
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
              onChange={(e) => edit({ values: { ...values, [key]: e.target.value } })}
              autoComplete="off"
            />
          </div>
        ))}
      </fieldset>

      {similar && <SimilarNote similar={similar} />}

      {label && <LabelCheck label={label} values={values} hasName={name.trim() !== ""} />}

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

/** The filled numbers are below the edge of a phone screen, and they are what has to be looked at now. */
function useScrollTo<T extends HTMLElement>(filledWith: unknown) {
  const ref = useRef<T>(null);
  useEffect(() => {
    // In braces: in new browsers scrollIntoView returns a promise, and React would take it for a cleanup.
    void ref.current?.scrollIntoView({ block: "end", behavior: "smooth" });
  }, [filledWith]);
  return ref;
}

/** Says where the numbers came from. */
function SimilarNote({ similar }: { similar: FoodFacts }) {
  const t = useTranslations("scanner.finder");
  const ref = useScrollTo<HTMLParagraphElement>(similar);
  return (
    <p ref={ref} className="bg-muted scroll-mb-4 rounded-md px-3 py-2 text-sm" role="status">
      {t(similar.source === "usda" ? "takenUsda" : "taken", { name: similar.name })}
    </p>
  );
}

type LabelCheckProps = { label: LabelFacts; values: Record<Nutrient, string>; hasName: boolean };

/** Asks to compare the numbers with the package and points at what looks wrong. */
function LabelCheck({ label, values, hasName }: LabelCheckProps) {
  const t = useTranslations("label");
  const td = useTranslations("diary");
  const [kcal, protein, fat, carbs] = NUTRIENTS.map(({ key }) => parseNumber(values[key]));
  const empty = NUTRIENTS.filter(({ key }) => !values[key].trim());
  // Unread numbers count as 0, so then only a sum that is too big already says something.
  const sum = kcal === null ? null : kcalMismatch(kcal, protein ?? 0, fat ?? 0, carbs ?? 0);
  const counted = sum !== null && (empty.length === 0 || sum > kcal!) ? sum : null;

  const ref = useScrollTo<HTMLDivElement>(label);

  return (
    <div ref={ref} className="bg-muted scroll-mb-4 grid gap-1 rounded-md px-3 py-2 text-sm" role="status">
      <p>{t("check")}</p>
      {label.basis === "100ml" && <p>{t("per100ml")}</p>}
      {label.basis === "portion" && <p className="font-medium">{t("perPortion")}</p>}
      {empty.length > 0 && (
        <p className="font-medium">{t("missing", { list: empty.map((n) => td(n.label).toLowerCase()).join(", ") })}</p>
      )}
      {counted !== null && <p className="font-medium">{t("mismatch", { kcal: counted })}</p>}
      {!hasName && <p>{t("addName")}</p>}
    </div>
  );
}
