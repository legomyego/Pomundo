"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { SearchStep } from "@/components/search/search-step";
import type { AmountContext } from "@/components/scanner/amount-step";
import { FoodForm } from "@/components/scanner/food-form";
import { ScanFlow } from "@/components/scanner/scan-dialog";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useFoodIndex, useOtherFoods } from "@/lib/foods/all-foods";
import { isDish } from "@/lib/foods/kinds";
import { saveFood } from "@/lib/foods/local-store";
import { findStateVariants } from "@/lib/foods/search";
import { emptyDraft, type Food, type FoodDraft } from "@/lib/foods/types";
import type { Recipe } from "@/lib/recipes/types";
import { useAppData } from "@/lib/store/store";

type Step =
  | { name: "search" }
  | { name: "amount"; food: Food }
  | { name: "recipe"; recipe: Recipe }
  /** id = the food being corrected, null = a new one. */
  | { name: "form"; id: string | null; draft: FoodDraft; back: Step };

export type RecipeAmountContext = { recipe: Recipe; backLabel: string; onBack: () => void };

type FlowProps = {
  /** The last step: how much, and what to do with it. */
  amount: (context: AmountContext) => React.ReactNode;
  /** Set where a recipe can be chosen as well as a food. */
  recipeAmount?: (context: RecipeAmountContext) => React.ReactNode;
  onQuickEntry?: () => void;
  /** Set where a dish that has no recipe yet can be made. `name` is what was typed in the search. */
  onCreateRecipe?: (name: string) => void;
  /** Asks for the amount of this dish at once. */
  recipe?: Recipe;
  /** Offer the dishes cooked for several days too. */
  withCooked?: boolean;
};

export type FoodDialogStart = "search" | "scan";

type Props = FlowProps & {
  /** null = closed. */
  start: FoodDialogStart | null;
  onClose: () => void;
  title: string;
};

/** Finds a food by name or barcode, then asks for the amount. */
export function FoodDialog({ start, onClose, title, ...flow }: Props) {
  return (
    <Dialog open={start !== null} onOpenChange={(open) => !open && onClose()}>
      {/* Unmounts with the dialog, so every opening starts from the beginning. */}
      {start && <FoodDialogContent start={start} title={title} {...flow} />}
    </Dialog>
  );
}

function FoodDialogContent({ start, title, ...flow }: FlowProps & { start: FoodDialogStart; title: string }) {
  const td = useTranslations("diary");
  const [mode, setMode] = useState(start);
  return (
    <DialogContent
      closeLabel={td("close")}
      placement={mode === "search" ? "top" : "center"}
      // Focusing the digits field would open the keyboard over the camera.
      onOpenAutoFocus={(e) => start === "scan" && e.preventDefault()}
    >
      <DialogHeader>
        <DialogTitle className="pr-6 leading-tight">{title}</DialogTitle>
      </DialogHeader>
      {mode === "scan" ? <ScanFlow amount={flow.amount} /> : <SearchFlow onScan={() => setMode("scan")} {...flow} />}
    </DialogContent>
  );
}

function SearchFlow({
  amount,
  recipeAmount,
  onScan,
  onQuickEntry,
  onCreateRecipe,
  recipe,
  withCooked,
}: FlowProps & { onScan: () => void }) {
  const t = useTranslations("search");
  const ts = useTranslations("scanner");
  const data = useAppData();
  const foods = useFoodIndex(data);
  const catalog = useOtherFoods(data);
  const [step, setStep] = useState<Step>(recipe ? { name: "recipe", recipe } : { name: "search" });
  const [query, setQuery] = useState("");

  if (!data) return null;
  const cooked = withCooked
    ? data.pantry.flatMap((item) => {
        const food = foods.get(item.foodId);
        return food && isDish(food) && item.gramsLeft > 0 ? [{ item, food }] : [];
      })
    : [];
  const backToSearch = { backLabel: t("back"), onBack: () => setStep({ name: "search" }) };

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
            cooked={cooked}
            onPick={(food) => setStep({ name: "amount", food })}
            onPickRecipe={recipeAmount && ((recipe) => setStep({ name: "recipe", recipe }))}
            onCreate={() =>
              setStep({
                name: "form",
                id: null,
                draft: { ...emptyDraft(null), name: query.trim() || null },
                back: step,
              })
            }
            onScan={onScan}
            onCreateRecipe={onCreateRecipe && (() => onCreateRecipe(query.trim()))}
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

    case "recipe":
      return (
        <>
          <DialogDescription className="sr-only">{ts("amount")}</DialogDescription>
          {recipeAmount?.({ recipe: step.recipe, ...backToSearch })}
        </>
      );

    case "amount":
      return (
        <>
          <DialogDescription className="sr-only">{ts("amount")}</DialogDescription>
          {amount({
            food: step.food,
            resolve: () => step.food,
            ...backToSearch,
            onEdit: () => setStep({ name: "form", id: step.food.id, draft: step.food, back: step }),
            variants: findStateVariants(step.food, data.foods, catalog),
            onVariant: (food) => setStep({ name: "amount", food }),
          })}
        </>
      );
  }
}
