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
import { useDraft } from "@/lib/drafts";
import { parseNumber } from "@/lib/numbers";
import type { Macros } from "@/lib/nutrition";

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  mealName: string;
  onSave: (entry: Macros & { note: string | null }) => void;
};

const FIELDS = [
  { key: "kcal", label: "calories", unit: "kcal" },
  { key: "protein", label: "protein", unit: "grams" },
  { key: "fat", label: "fat", unit: "grams" },
  { key: "carbs", label: "carbs", unit: "grams" },
] as const;

const EMPTY: { note: string; values: Record<keyof Macros, string> } = {
  note: "",
  values: { kcal: "", protein: "", fat: "", carbs: "" },
};

export function AddEntryDialog({ open, onOpenChange, mealName, onSave }: Props) {
  const t = useTranslations("diary");
  const { value: form, set: setForm, reset: resetForm } = useDraft("diary/quick-entry", EMPTY);
  const { note, values } = form;
  const [error, setError] = useState<string | null>(null);

  function reset() {
    resetForm();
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
              onChange={(e) => setForm((f) => ({ ...f, note: e.target.value }))}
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
                  onChange={(e) => setForm((f) => ({ ...f, values: { ...f.values, [key]: e.target.value } }))}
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
