"use client";

import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import type { AmountContext } from "@/components/scanner/amount-step";
import { FoodForm } from "@/components/scanner/food-form";
import { ScanStep } from "@/components/scanner/scan-step";
import { Button } from "@/components/ui/button";
import { DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { findFoodByBarcode, keepFood, saveFood } from "@/lib/foods/local-store";
import { emptyDraft, isComplete, type BarcodeLookup, type FoodDraft, type FoodInput } from "@/lib/foods/types";

type Step =
  | { name: "scan" }
  | { name: "searching"; code: string }
  | { name: "failed"; code: string; reason: "Busy" | "Limit" | "Failed" }
  | { name: "form"; reason: "not-found" | "incomplete" | "edit"; code: string; draft: FoodDraft; back: Step }
  | { name: "amount"; code: string; food: FoodInput };

type RenderAmount = (context: AmountContext) => React.ReactNode;

const SCAN: Step = { name: "scan" };

/** Barcode → product → amount. Shown inside a FoodDialog. */
export function ScanFlow({ amount }: { amount: RenderAmount }) {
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
        next = { name: "failed", code, reason: res.status === 503 ? "Busy" : res.status === 429 ? "Limit" : "Failed" };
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
      next = { name: "failed", code, reason: "Failed" };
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
          <DialogDescription role="alert">{t(`lookup${step.reason}`)}</DialogDescription>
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
          <Amount
            render={amount}
            food={step.food}
            resolve={() => keepFood(step.food)}
            backLabel={t("scanAgain")}
            onBack={backToScan}
            onEdit={() => setStep({ name: "form", reason: "edit", code: step.code, draft: step.food, back: step })}
          />
        </>
      );
  }
}

function Amount({ render, ...context }: AmountContext & { render: RenderAmount }) {
  return render(context);
}
