"use client";

import { useTranslations } from "next-intl";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { formatInput } from "@/lib/numbers";
import type { Macros } from "@/lib/nutrition";

/** КБЖУ with their names and units in the "diary" messages. */
export const MACRO_FIELDS = [
  { key: "kcal", label: "calories", unit: "kcal" },
  { key: "protein", label: "protein", unit: "grams" },
  { key: "fat", label: "fat", unit: "grams" },
  { key: "carbs", label: "carbs", unit: "grams" },
] as const;

/** КБЖУ as they are typed. */
export type MacroFields = Record<keyof Macros, string>;

export const EMPTY_MACROS: MacroFields = { kcal: "", protein: "", fat: "", carbs: "" };

export const toMacroFields = (m: Record<keyof Macros, number | null>): MacroFields => ({
  kcal: formatInput(m.kcal),
  protein: formatInput(m.protein),
  fat: formatInput(m.fat),
  carbs: formatInput(m.carbs),
});

type Props = {
  /** The fields get the ids "goal-kcal" and so on. */
  idPrefix: string;
  values: MacroFields;
  invalid?: (key: keyof Macros) => boolean;
  onChange: (key: keyof Macros, value: string) => void;
};

/** Four fields, two in a row of the grid around them. */
export function MacroInputs({ idPrefix, values, invalid, onChange }: Props) {
  const t = useTranslations("diary");
  return MACRO_FIELDS.map(({ key, label, unit }) => (
    <div key={key} className="grid gap-2">
      <Label htmlFor={`${idPrefix}-${key}`}>
        {t(label)}, {t(unit)}
      </Label>
      <Input
        id={`${idPrefix}-${key}`}
        inputMode="decimal"
        autoComplete="off"
        value={values[key]}
        aria-invalid={invalid?.(key) || undefined}
        onChange={(e) => onChange(key, e.target.value)}
      />
    </div>
  ));
}
