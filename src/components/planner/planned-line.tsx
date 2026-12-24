"use client";

import { useTranslations } from "next-intl";
import { Check, Plus, Trash2 } from "lucide-react";
import { useMacroLine } from "@/components/diary/macro-line";
import { Button } from "@/components/ui/button";
import type { FoodIndex } from "@/lib/foods/all-foods";
import { plannerActions } from "@/lib/planner/actions";
import type { PlannedMeal } from "@/lib/planner/types";

type Props = { item: PlannedMeal; foods: FoodIndex; canDelete?: boolean };

/** One planned food or dish with its way into the diary. */
export function PlannedLine({ item, foods, canDelete = false }: Props) {
  const t = useTranslations("planner");
  const line = useMacroLine();
  return (
    <li className="flex items-center gap-1 py-1.5 text-sm">
      <div className="min-w-0 flex-1">
        <p className="break-words">{item.name}</p>
        <p className="text-muted-foreground text-xs tabular-nums">
          {t("grams", { grams: item.grams })} · {line(item)}
          {item.buy !== "portion" && <span className="block">{t(`buyNote.${item.buy}`)}</span>}
        </p>
      </div>
      {item.eaten ? (
        <Button
          variant="ghost"
          size="sm"
          className="text-primary"
          title={t("unmark")}
          aria-label={t("unmarkItem", { name: item.name })}
          onClick={() => plannerActions.setEaten(item, false)}
        >
          <Check />
          {t("eaten")}
        </Button>
      ) : (
        <Button
          variant="ghost"
          size="sm"
          aria-label={t("eatItem", { name: item.name })}
          onClick={() => plannerActions.eat([item], foods)}
        >
          <Plus />
          {t("eat")}
        </Button>
      )}
      {canDelete && (
        <Button
          variant="ghost"
          size="icon"
          className="size-8"
          aria-label={t("delete", { name: item.name })}
          onClick={() => plannerActions.delete(item.id)}
        >
          <Trash2 />
        </Button>
      )}
    </li>
  );
}
