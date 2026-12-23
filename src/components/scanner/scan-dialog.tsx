"use client";

import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { AmountStep } from "@/components/scanner/amount-step";
import { FoodForm } from "@/components/scanner/food-form";
import { ScanStep } from "@/components/scanner/scan-step";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { findFoodByBarcode, saveFood } from "@/lib/foods/local-store";
import { isComplete, type BarcodeLookup, type FoodDraft, type FoodInput } from "@/lib/foods/types";
import { macrosForGrams, type Macros } from "@/lib/nutrition";

type EntryInput = Macros & { note: string; foodId: string; grams: number };

type Step =
  | { name: "scan" }
  | { name: "searching"; code: string }
  | { name: "failed"; code: string; busy: boolean }
  | { name: "form"; reason: "not-found" | "incomplete" | "edit"; code: string; draft: FoodDraft; back: Step }
  | { name: "amount"; code: string; food: FoodInput };

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  mealName: string;
  onSave: (entry: EntryInput) => void;
};

const SCAN: Step = { name: "scan" };

function emptyDraft(code: string): FoodDraft {
  return {
    name: null,
    brand: null,
    barcode: code,
    kcal: null,
    protein: null,
    fat: null,
    carbs: null,
    fiber: null,
    sugar: null,
    salt: null,
    packageGrams: null,
    source: "user",
    sourceRef: null,
  };
}

export function ScanDialog({ open, onOpenChange, mealName, onSave }: Props) {
  const t = useTranslations("scanner");
  const td = useTranslations("diary");

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        closeLabel={td("close")}
        className="max-h-[calc(100dvh-2rem)] overflow-y-auto"
        // Focusing the digits field would open the keyboard over the camera.
        onOpenAutoFocus={(e) => e.preventDefault()}
      >
        <DialogHeader>
          <DialogTitle className="pr-6 leading-tight">{t("title", { meal: mealName })}</DialogTitle>
        </DialogHeader>
        {/* Unmounts with the dialog, so every opening starts from the camera. */}
        <ScanFlow
          onSave={(entry) => {
            onSave(entry);
            onOpenChange(false);
          }}
        />
      </DialogContent>
    </Dialog>
  );
}

function ScanFlow({ onSave }: { onSave: (entry: EntryInput) => void }) {
  const t = useTranslations("scanner");
  const [step, setStep] = useState<Step>(SCAN);
  const request = useRef<AbortController | null>(null);

  useEffect(() => () => request.current?.abort(), []);

  function backToScan() {
    request.current?.abort();
    setStep(SCAN);
  }

  async function search(code: string) {
    const saved = findFoodByBarcode(code);
    if (saved) {
      setStep({ name: "amount", code, food: saved });
      return;
    }

    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setStep({ name: "searching", code });

    let next: Step;
    try {
      const res = await fetch(`/api/foods/barcode/${code}`, { signal: controller.signal });
      if (!res.ok) {
        next = { name: "failed", code, busy: res.status === 503 };
      } else {
        const lookup = (await res.json()) as BarcodeLookup;
        if (lookup.status === "not_found") {
          next = { name: "form", reason: "not-found", code, draft: emptyDraft(code), back: SCAN };
        } else if (isComplete(lookup.food)) {
          next = { name: "amount", code, food: lookup.food };
        } else {
          next = { name: "form", reason: "incomplete", code, draft: lookup.food, back: SCAN };
        }
      }
    } catch {
      next = { name: "failed", code, busy: false };
    }
    if (!controller.signal.aborted) setStep(next);
  }

  switch (step.name) {
    case "scan":
      return (
        <>
          <DialogDescription>{t("hint")}</DialogDescription>
          <ScanStep onCode={search} />
        </>
      );

    case "searching":
      return (
        <>
          <DialogDescription role="status">{t("searching", { code: step.code })}</DialogDescription>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={backToScan}>
              {t("back")}
            </Button>
          </DialogFooter>
        </>
      );

    case "failed":
      return (
        <>
          <DialogDescription role="alert">{step.busy ? t("lookupBusy") : t("lookupFailed")}</DialogDescription>
          <DialogFooter className="flex-wrap">
            <Button type="button" variant="outline" onClick={backToScan}>
              {t("scanAgain")}
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={() =>
                setStep({ name: "form", reason: "edit", code: step.code, draft: emptyDraft(step.code), back: step })
              }
            >
              {t("enterManually")}
            </Button>
            <Button type="button" onClick={() => search(step.code)}>
              {t("retry")}
            </Button>
          </DialogFooter>
        </>
      );

    case "form":
      return (
        <>
          <DialogDescription>
            {step.reason === "not-found" && t("notFoundHint", { code: step.code })}
            {step.reason === "incomplete" && t("incompleteHint")}
            {step.reason === "edit" && t("editHint")}
          </DialogDescription>
          <FoodForm
            draft={step.draft}
            onBack={() => setStep(step.back)}
            onSave={(food) => setStep({ name: "amount", code: step.code, food: saveFood(food) })}
          />
        </>
      );

    case "amount":
      return (
        <>
          <DialogDescription className="sr-only">{t("amount")}</DialogDescription>
          <AmountStep
            food={step.food}
            onScanAgain={backToScan}
            onEdit={() => setStep({ name: "form", reason: "edit", code: step.code, draft: step.food, back: step })}
            onSave={(grams) => {
              // A product found in the database is saved only when it is actually used.
              const food = saveFood(step.food);
              onSave({ ...macrosForGrams(food, grams), note: food.name, foodId: food.id, grams });
            }}
          />
        </>
      );
  }
}
