"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { usePrice } from "@/components/pantry/use-price";
import { Button } from "@/components/ui/button";
import { DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useFoodIndex } from "@/lib/foods/all-foods";
import { saveFood } from "@/lib/foods/local-store";
import type { Food, FoodInput } from "@/lib/foods/types";
import { parseNumber, round2 } from "@/lib/numbers";
import { pantryActions } from "@/lib/pantry/actions";
import { canExtend } from "@/lib/store/data";
import { useAppData } from "@/lib/store/store";

const MAX_GRAMS = 1_000_000;
const show = (v: number | null | undefined) => (v ? String(round2(v)).replace(".", ",") : "");

type Props = {
  food: FoodInput;
  /** The food with its id; saves a scanned product. */
  resolve: () => Food;
  /** Weight of the package bought last time. */
  packageGrams: number | null;
  /** Grams on the shopping list: so many pieces are filled in. */
  neededGrams?: number | null;
  onBack: () => void;
  backLabel?: string;
  onDone: () => void;
};

/** What was bought: packages by weight or pieces, with an optional price. Puts it into the stock. */
export function PurchaseForm({ food, resolve, packageGrams, neededGrams, onBack, backLabel, onDone }: Props) {
  const t = useTranslations("purchase");
  const tf = useTranslations("food");
  const te = useTranslations("expiry");
  const price = usePrice();
  const [pieces, setPieces] = useState(Boolean(food.pieceGrams));
  const [count, setCount] = useState(() => {
    if (!food.pieceGrams) return "1";
    return neededGrams ? String(Math.ceil(neededGrams / food.pieceGrams)) : "";
  });
  const [unit, setUnit] = useState(show(food.pieceGrams ?? packageGrams ?? food.packageGrams));
  const [cost, setCost] = useState("");
  const [bestBefore, setBestBefore] = useState("");
  const data = useAppData();
  const foods = useFoodIndex(data);
  const [invalid, setInvalid] = useState(false);

  const parsedCount = parseNumber(count) ?? 0;
  const parsedUnit = parseNumber(unit) ?? 0;
  const parsedCost = parseNumber(cost);
  const grams = round2(parsedCount * parsedUnit);
  const valid = grams > 0 && grams <= MAX_GRAMS && !Number.isNaN(parsedCost);
  // The price of pieces is for all of them: that is how a box of eggs is sold.
  const priceCents = parsedCost === null ? null : Math.round(parsedCost * 100 * (pieces ? 1 : parsedCount));

  function switchTo(next: boolean) {
    setPieces(next);
    setCount(next ? "" : "1");
    setUnit(show(next ? food.pieceGrams : (packageGrams ?? food.packageGrams)));
    setInvalid(false);
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!valid) {
      setInvalid(true);
      return;
    }
    let saved = resolve();
    if (pieces && saved.pieceGrams !== parsedUnit) saved = saveFood({ ...saved, pieceGrams: parsedUnit }, saved.id);
    pantryActions.buy(
      { food: saved, grams, packageGrams: pieces ? grams : parsedUnit, priceCents, bestBefore: bestBefore || null },
      foods,
    );
    onDone();
  }

  const field = (id: string, label: string, value: string, set: (v: string) => void, placeholder?: string) => (
    <div className="grid gap-2">
      <Label htmlFor={id}>{label}</Label>
      <Input
        id={id}
        inputMode="decimal"
        autoComplete="off"
        placeholder={placeholder}
        value={value}
        onChange={(e) => {
          set(e.target.value);
          setInvalid(false);
        }}
      />
    </div>
  );

  return (
    <form onSubmit={handleSubmit} className="grid min-w-0 gap-4">
      <p className="text-base font-medium break-words">
        {food.name}
        {food.state && <span className="text-muted-foreground"> · {tf(`stateWeight.${food.state}`)}</span>}
      </p>

      <div role="group" aria-label={t("by")} className="flex gap-2">
        {[false, true].map((byPieces) => (
          <Button
            key={String(byPieces)}
            type="button"
            size="sm"
            variant={byPieces === pieces ? "default" : "outline"}
            aria-pressed={byPieces === pieces}
            onClick={() => switchTo(byPieces)}
          >
            {t(byPieces ? "pieces" : "weight")}
          </Button>
        ))}
      </div>

      <div className="grid grid-cols-2 items-end gap-3">
        {field("purchase-count", t(pieces ? "count" : "packs"), count, setCount)}
        {field("purchase-unit", t(pieces ? "pieceGrams" : "packGrams"), unit, setUnit)}
      </div>
      {field("purchase-price", t(pieces ? "priceAll" : "pricePack"), cost, setCost, t("optional"))}
      {data && canExtend(data) && (
        <div className="grid gap-2">
          <Label htmlFor="purchase-date">{te("purchase")}</Label>
          <Input
            id="purchase-date"
            type="date"
            value={bestBefore}
            onChange={(e) => setBestBefore(e.target.value)}
          />
        </div>
      )}

      <p className="min-h-5 text-sm font-medium tabular-nums" aria-live="polite">
        {valid && (priceCents === null ? t("total", { grams }) : t("totalPrice", { grams, price: price(priceCents) }))}
      </p>
      {invalid && (
        <p className="text-destructive text-sm" role="alert">
          {t("invalid")}
        </p>
      )}

      <DialogFooter>
        <Button type="button" variant="outline" onClick={onBack}>
          {backLabel ?? t("back")}
        </Button>
        <Button type="submit">{t("submit")}</Button>
      </DialogFooter>
    </form>
  );
}
