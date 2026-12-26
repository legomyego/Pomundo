"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { EMPTY_MACROS, MACRO_FIELDS, MacroInputs, toMacroFields, type MacroFields } from "@/components/diary/macro-inputs";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { FormError } from "@/components/ui/form-error";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { partOf } from "@/lib/diary/edit";
import type { DiaryEntry } from "@/lib/diary/types";
import { useDraft } from "@/lib/drafts";
import { parseNumber } from "@/lib/numbers";
import type { Macros } from "@/lib/nutrition";

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  mealName: string;
  /** The entry to correct. Missing = a new one. */
  entry?: DiaryEntry;
  onSave: (entry: Macros & { note: string | null }) => void;
};

const EMPTY: { note: string; values: MacroFields } = { note: "", values: EMPTY_MACROS };

export function AddEntryDialog({ open, onOpenChange, mealName, entry, onSave }: Props) {
  const t = useTranslations("diary");
  const te = useTranslations("editEntry");
  const {
    value: form,
    set: setForm,
    clear: clearDraft,
    reset: resetForm,
  } = useDraft(
    entry ? `diary/entry/${entry.id}` : "diary/quick-entry",
    entry ? { note: entry.note ?? "", values: toMacroFields(entry) } : EMPTY,
  );
  const { note, values } = form;
  const [error, setError] = useState<string | null>(null);

  function reset() {
    // The window of an entry is gone at once, before the draft follows the form.
    clearDraft();
    resetForm();
    setError(null);
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const parsed = Object.fromEntries(MACRO_FIELDS.map(({ key }) => [key, parseNumber(values[key])])) as Record<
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
            <MacroInputs
              idPrefix="entry"
              values={values}
              invalid={(key) => key === "kcal" && error !== null}
              onChange={(key, value) => setForm((f) => ({ ...f, values: { ...f.values, [key]: value } }))}
            />
          </div>

          {entry && (
            <div className="grid gap-2">
              <p className="text-sm font-medium">{te("part")}</p>
              <div className="flex flex-wrap gap-2">
                {([["wholePart", 1], ["halfPart", 0.5], ["quarterPart", 0.25]] as const).map(([label, share]) => (
                  <Button
                    key={label}
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setForm((f) => ({ ...f, values: toMacroFields(partOf(entry, share)) }))}
                  >
                    {te(label)}
                  </Button>
                ))}
              </div>
            </div>
          )}

          {error && <FormError>{error}</FormError>}

          <DialogFooter pinned>
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                if (entry) reset();
                onOpenChange(false);
              }}
            >
              {t("cancel")}
            </Button>
            <Button type="submit">{t("save")}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
