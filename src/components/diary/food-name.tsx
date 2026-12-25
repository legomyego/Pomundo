"use client";

import { useTranslations } from "next-intl";
import type { FoodState } from "@/lib/foods/types";

type Props = { name: string; state?: FoodState | null };

/** The name with the weight it is counted by: "Рис · сухой вес". */
export function FoodName({ name, state }: Props) {
  const t = useTranslations("food");
  return (
    <>
      {name}
      {state && <span className="text-muted-foreground"> · {t(`stateWeight.${state}`)}</span>}
    </>
  );
}
