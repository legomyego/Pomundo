"use client";

import { useFormatter, useTranslations } from "next-intl";
import type { Offer } from "@/lib/talk/offer";

/** What an offer is made of: "Овсянка 60 г" each. A dish alone is told by its ingredients. */
export function useOfferLines(): (offer: Offer) => string[] {
  const t = useTranslations("diary");
  const format = useFormatter();
  return (offer) => {
    const line = (name: string, grams: number | null) =>
      grams === null ? name : `${name} ${format.number(grams, { maximumFractionDigits: 0 })}\u00a0${t("grams")}`;
    if (offer.kind !== "recipe") return offer.items.map((i) => line(i.name ?? t("quickEntry"), i.grams));
    const [recipe] = offer.recipes;
    return recipe.items.map((i) => line(offer.foods.find((f) => f.id === i.foodId)?.name ?? "?", i.grams));
  };
}
