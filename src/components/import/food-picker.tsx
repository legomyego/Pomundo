"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { FoodForm } from "@/components/scanner/food-form";
import { SearchStep } from "@/components/search/search-step";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useCatalog } from "@/lib/foods/catalog";
import { saveFood } from "@/lib/foods/local-store";
import { emptyDraft, type Food, type FoodDraft } from "@/lib/foods/types";
import type { Macros } from "@/lib/nutrition";
import type { Product } from "@/lib/sheet-import/plan";
import { useAppData } from "@/lib/store/store";

/** What to open: the search, or the form of a new food with the values worked out from the sheet. */
export type PickRequest = { product: Product; estimate: Macros | null };

type Props = {
  request: PickRequest | null;
  onClose: () => void;
  onPick: (product: Product, food: Food) => void;
};

export function FoodPicker({ request, onClose, onPick }: Props) {
  const t = useTranslations("import");
  const td = useTranslations("diary");

  return (
    <Dialog open={request !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        closeLabel={td("close")}
        className="top-4 max-h-[calc(100dvh-2rem)] translate-y-0 overflow-y-auto"
      >
        <DialogHeader>
          <DialogTitle className="pr-6 leading-tight">
            {request && t("pickTitle", { name: request.product.name })}
          </DialogTitle>
        </DialogHeader>
        {request && (
          <PickFlow
            request={request}
            onPick={(food) => {
              onPick(request.product, food);
              onClose();
            }}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function PickFlow({ request, onPick }: { request: PickRequest; onPick: (food: Food) => void }) {
  const t = useTranslations("import");
  const ts = useTranslations("search");
  const { product, estimate } = request;
  const data = useAppData();
  const catalog = useCatalog();
  const [query, setQuery] = useState(product.name);
  const newFood = (name: string, values: Macros | null): FoodDraft => ({
    ...emptyDraft(null),
    name: name.trim() || null,
    state: product.state,
    ...values,
  });
  const [draft, setDraft] = useState<FoodDraft | null>(() => (estimate ? newFood(product.name, estimate) : null));

  if (!data) return null;

  if (draft) {
    return (
      <>
        <DialogDescription>{estimate ? t("estimatedHint") : ts("createHint")}</DialogDescription>
        <FoodForm draft={draft} onBack={() => setDraft(null)} onSave={(food) => onPick(saveFood(food))} />
      </>
    );
  }
  return (
    <>
      <DialogDescription>{t("pickHint")}</DialogDescription>
      <SearchStep
        query={query}
        onQueryChange={setQuery}
        data={data}
        catalog={catalog}
        onPick={onPick}
        onCreate={() => setDraft(newFood(query, null))}
      />
    </>
  );
}
