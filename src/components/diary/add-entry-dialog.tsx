"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { Macros } from "@/lib/nutrition";

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  mealName: string;
  onSave: (entry: Macros & { note: string | null }) => void;
};

/** Accepts "12,5" as well as "12.5". Empty = 0 for macros. */
function parseNumber(value: string): number | null {
  const v = value.trim().replace(",", ".");
  if (v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 ? n : NaN;
}

const FIELDS = [
  { key: "kcal", label: "calories", unit: "kcal" },
  { key: "protein", label: "protein", unit: "grams" },
  { key: "fat", label: "fat", unit: "grams" },
  { key: "carbs", label: "carbs", unit: "grams" },
] as const;

export function AddEntryDialog({ open, onOpenChange, mealName, onSave }: Props) {
  const t = useTranslations("diary");
  const [note, setNote] = useState("");
  const [values, setValues] = useState<Record<keyof Macros, string>>({ kcal: "", protein: "", fat: "", carbs: "" });
  const [error, setError] = useState<string | null>(null);

  function reset() {
    setNote("");
    setValues({ kcal: "", protein: "", fat: "", carbs: "" });
    setError(null);
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const parsed = Object.fromEntries(FIELDS.map(({ key }) => [key, parseNumber(values[key])])) as Record<
      keyof Macros,
      number | null
    >;
    if (parsed.kcal === null || Object.values(parsed).some((v) => Number.isNaN(v))) {
      setError(t("kcalRequired"));
      return;
    }
    onSave({
      note: note.trim() || null,
      kcal: parsed.kcal,
      protein: parsed.protein ?? 0,
      fat: parsed.fat ?? 0,
      carbs: parsed.carbs ?? 0,
    });
    reset();
    onOpenChange(false);
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (!o) reset();
        onOpenChange(o);
      }}
    >
      <DialogContent closeLabel={t("close")}>
        <form onSubmit={handleSubmit} className="grid gap-4">
          <DialogHeader>
            <DialogTitle>{t("entryTitle", { meal: mealName })}</DialogTitle>
            <DialogDescription>{t("entryHint")}</DialogDescription>
          </DialogHeader>

          <div className="grid gap-2">
            <Label htmlFor="entry-note">{t("entryNote")}</Label>
            <Input
              id="entry-note"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder={t("entryNotePlaceholder")}
              autoComplete="off"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            {FIELDS.map(({ key, label, unit }) => (
              <div key={key} className="grid gap-2">
                <Label htmlFor={`entry-${key}`}>
                  {t(label)}, {t(unit)}
                </Label>
                <Input
                  id={`entry-${key}`}
                  inputMode="decimal"
                  value={values[key]}
                  onChange={(e) => setValues((v) => ({ ...v, [key]: e.target.value }))}
                  aria-invalid={key === "kcal" && error ? true : undefined}
                  autoComplete="off"
                />
              </div>
            ))}
          </div>

          {error && (
            <p className="text-destructive text-sm" role="alert">
              {error}
            </p>
          )}

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              {t("cancel")}
            </Button>
            <Button type="submit">{t("save")}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
