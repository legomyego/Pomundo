"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { PackageState } from "@/components/pantry/package-state";
import { Checkbox } from "@/components/ui/checkbox";
import { FormError } from "@/components/ui/form-error";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useFoodIndex } from "@/lib/foods/all-foods";
import type { Food, FoodInput } from "@/lib/foods/types";
import { MAX_STOCK_GRAMS } from "@/lib/max-amounts";
import { formatInput, parseNumber } from "@/lib/numbers";
import { pantryActions } from "@/lib/pantry/actions";
import { asKept, homeGuess, isUnknownAtHome, keptGrams, leftGuess } from "@/lib/pantry/at-home";
import { useAppData } from "@/lib/store/store";

/** Grams typed by the user, null = not a usable amount. */
export function readGrams(text: string): number | null {
  const grams = parseNumber(text);
  return grams !== null && grams > 0 && grams <= MAX_STOCK_GRAMS ? grams : null;
}

/** Weight of a full package, not required: null = left empty, NaN = not a usable amount. */
export const readPackage = (text: string): number | null => (text.trim() === "" ? null : (readGrams(text) ?? NaN));

/**
 * The question whether a food that is being added is at home. It is asked only when the stock has none of it.
 * whole = everything that is at home, rest = what is left after the amount was eaten.
 */
export function useHomeStock(food: FoodInput, ask: "whole" | "rest") {
  const t = useTranslations("home");
  const tf = useTranslations("food");
  const data = useAppData();
  const foods = useFoodIndex(data);
  const [checked, setChecked] = useState(false);
  /** null = not touched, the suggested amount is shown. */
  const [typed, setTyped] = useState<string | null>(null);
  /** null = not touched, the weight the food is sold by is shown. */
  const [typedPackage, setTypedPackage] = useState<string | null>(null);
  const [opened, setOpened] = useState(false);
  const [invalid, setInvalid] = useState(false);

  const asked = data !== null && isUnknownAtHome(food, data.pantry, foods);
  const kept = asKept(food, foods);
  const packageText = typedPackage ?? formatInput(kept.packageGrams);
  const packageGrams = readPackage(packageText);

  function text(grams: number | null): string {
    if (typed !== null) return typed;
    if (opened) return "";
    const same = grams === null ? null : keptGrams(food, kept, grams);
    const sold = { ...kept, packageGrams: packageGrams || null };
    return formatInput(ask === "whole" ? homeGuess(sold, same) : leftGuess(sold, same));
  }

  /** null = not a usable amount, "unknown" = an opened package without one. */
  function amount(grams: number | null): number | "unknown" | null {
    const value = text(grams);
    return opened && value.trim() === "" ? "unknown" : readGrams(value);
  }

  return {
    question: (grams: number | null) =>
      asked && (
        <div className="grid gap-2">
          <label className="flex items-start gap-2 text-sm">
            <Checkbox
              checked={checked}
              onCheckedChange={(on) => {
                setChecked(on);
                setInvalid(false);
              }}
            />
            <span>
              {t(ask)}
              <span className="text-muted-foreground block text-xs">
                {checked && kept !== food && kept.state
                  ? t("kept", { food: kept.name, state: tf(`stateWeight.${kept.state}`) })
                  : !checked && t("unchecked")}
              </span>
            </span>
          </label>
          {checked && (
            <div className="grid gap-2 pl-6">
              <PackageState
                opened={opened}
                past={ask === "rest"}
                onChange={(next) => {
                  setOpened(next);
                  setTyped(null);
                  setInvalid(false);
                }}
              />
              <Label htmlFor="home-package">{t("package")}</Label>
              <Input
                id="home-package"
                inputMode="decimal"
                autoComplete="off"
                value={packageText}
                aria-invalid={(invalid && Number.isNaN(packageGrams)) || undefined}
                onChange={(e) => {
                  setTypedPackage(e.target.value);
                  setInvalid(false);
                }}
              />
              <Label htmlFor="home-grams">{t(ask === "whole" ? "grams" : "gramsRest")}</Label>
              <Input
                id="home-grams"
                placeholder={opened ? "?" : undefined}
                inputMode="decimal"
                autoComplete="off"
                value={text(grams)}
                aria-invalid={(invalid && amount(grams) === null) || undefined}
                onChange={(e) => {
                  setTyped(e.target.value);
                  setInvalid(false);
                }}
              />
              {invalid && <FormError>{t("invalid")}</FormError>}
            </div>
          )}
        </div>
      ),

    /** false = ticked, but without a usable amount. */
    isReady(grams: number | null): boolean {
      const ready = !asked || !checked || (amount(grams) !== null && !Number.isNaN(packageGrams));
      setInvalid(!ready);
      return ready;
    },

    /** `saved` is the same food with its id. */
    save(saved: Food, grams: number | null): void {
      const found = amount(grams);
      if (!asked || !checked || found === null) return;
      const item = { food: asKept(saved, foods), grams: found === "unknown" ? null : found, packageGrams };
      pantryActions.have([item], foods);
    },
  };
}
