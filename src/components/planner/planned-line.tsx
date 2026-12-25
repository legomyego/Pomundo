"use client";

import { useTranslations } from "next-intl";
import { Check, Plus, Trash2 } from "lucide-react";
import { useMacroLine } from "@/components/diary/macro-line";
import { useMissingLine } from "@/components/suggest/amounts";
import { Button } from "@/components/ui/button";
import type { FoodIndex } from "@/lib/foods/all-foods";
import { plannerActions } from "@/lib/planner/actions";
import type { PlanLacks } from "@/lib/planner/needs";
import type { PlannedMeal } from "@/lib/planner/types";

type Props = { item: PlannedMeal; foods: FoodIndex; lacks: PlanLacks; canDelete?: boolean };

/** One planned food or dish with its way into the diary. */
export function PlannedLine({ item, foods, lacks, canDelete = false }: Props) {
  const t = useTranslations("planner");
  const line = useMacroLine();
  const tr = useTranslations("restDay");
  const missingLine = useMissingLine(foods);
  const missing = lacks.get(item.id)?.missing ?? [];
  return (
    <li className="flex items-center gap-1 py-1.5 text-sm">
      <div className="min-w-0 flex-1">
        <p className="break-words">{item.name}</p>
        <p className="text-muted-foreground text-xs tabular-nums">
          {t("grams", { grams: item.grams })} · {line(item)}
          {item.buy !== "portion" && <span className="block">{t(`buyNote.${item.buy}`)}</span>}
          {missing.length > 0 && (
            <span className="block break-words">
              {item.foodId
                ? tr("buyMore", { grams: Math.ceil(missing[0].grams) })
                : tr("buyFoods", { foods: missingLine(missing) })}
            </span>
          )}
        </p>
      </div>
      {item.eaten ? (
        <Button
          variant="ghost"
          size="icon"
          className="text-primary"
          title={t("unmark")}
          aria-label={t("unmarkItem", { name: item.name })}
          onClick={() => plannerActions.setEaten(item, false)}
        >
          <Check className="size-5" />
        </Button>
      ) : (
        <Button
          variant="outline"
          size="icon"
          className="size-9"
          title={t("eat")}
          aria-label={t("eatItem", { name: item.name })}
          onClick={() => plannerActions.eat([item], foods)}
        >
          <Plus />
        </Button>
      )}
      {canDelete && (
        <Button
          variant="ghost"
          size="icon"
          aria-label={t("delete", { name: item.name })}
          onClick={() => plannerActions.delete(item.id)}
        >
          <Trash2 />
        </Button>
      )}
    </li>
  );
}
