"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { SearchStep } from "@/components/search/search-step";
import { AmountStep } from "@/components/scanner/amount-step";
import { FoodForm } from "@/components/scanner/food-form";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import type { FoodEntryInput } from "@/lib/diary/types";
import { useCatalog } from "@/lib/foods/catalog";
import { saveFood } from "@/lib/foods/local-store";
import { findStateVariants } from "@/lib/foods/search";
import { emptyDraft, type Food, type FoodDraft } from "@/lib/foods/types";
import { macrosForGrams } from "@/lib/nutrition";
import { useAppData } from "@/lib/store/store";

type Step =
  | { name: "search" }
  | { name: "amount"; food: Food }
  /** id = the food being corrected, null = a new one. */
  | { name: "form"; id: string | null; draft: FoodDraft; back: Step };

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  mealName: string;
  onSave: (entry: FoodEntryInput) => void;
  onScan: () => void;
  onQuickEntry: () => void;
};

export function SearchDialog({ open, onOpenChange, mealName, onSave, onScan, onQuickEntry }: Props) {
  const t = useTranslations("search");
  const td = useTranslations("diary");

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        closeLabel={td("close")}
        // At the top of the screen, so that the phone keyboard does not cover the results.
        className="top-4 max-h-[calc(100dvh-2rem)] translate-y-0 overflow-y-auto"
      >
        <DialogHeader>
          <DialogTitle className="pr-6 leading-tight">{t("title", { meal: mealName })}</DialogTitle>
        </DialogHeader>
        {/* Unmounts with the dialog, so every opening starts from an empty search. */}
        <SearchFlow
          onScan={onScan}
          onQuickEntry={onQuickEntry}
          onSave={(entry) => {
            onSave(entry);
            onOpenChange(false);
          }}
        />
      </DialogContent>
    </Dialog>
  );
}

function SearchFlow({ onSave, onScan, onQuickEntry }: Pick<Props, "onSave" | "onScan" | "onQuickEntry">) {
  const t = useTranslations("search");
  const ts = useTranslations("scanner");
  const data = useAppData();
  const catalog = useCatalog();
  const [step, setStep] = useState<Step>({ name: "search" });
  const [query, setQuery] = useState("");

  if (!data) return null;

  switch (step.name) {
    case "search":
      return (
        <>
          <DialogDescription className="sr-only">{t("hint")}</DialogDescription>
          <SearchStep
            query={query}
            onQueryChange={setQuery}
            data={data}
            catalog={catalog}
            onPick={(food) => setStep({ name: "amount", food })}
            onCreate={() =>
              setStep({ name: "form", id: null, draft: { ...emptyDraft(null), name: query.trim() || null }, back: step })
            }
            onScan={onScan}
            onQuickEntry={onQuickEntry}
          />
        </>
      );

    case "form":
      return (
        <>
          <DialogDescription>{step.id ? ts("editHint") : t("createHint")}</DialogDescription>
          <FoodForm
            draft={step.draft}
            onBack={() => setStep(step.back)}
            onSave={(food) => setStep({ name: "amount", food: saveFood(food, step.id) })}
          />
        </>
      );

    case "amount":
      return (
        <>
          <DialogDescription className="sr-only">{ts("amount")}</DialogDescription>
          <AmountStep
            food={step.food}
            variants={findStateVariants(step.food, data.foods, catalog)}
            onVariant={(food) => setStep({ name: "amount", food })}
            backLabel={t("back")}
            onBack={() => setStep({ name: "search" })}
            onEdit={() => setStep({ name: "form", id: step.food.id, draft: step.food, back: step })}
            onSave={(grams) =>
              onSave({
                ...macrosForGrams(step.food, grams),
                note: step.food.name,
                foodId: step.food.id,
                grams,
                ...(step.food.state && { state: step.food.state }),
              })
            }
          />
        </>
      );
  }
}
