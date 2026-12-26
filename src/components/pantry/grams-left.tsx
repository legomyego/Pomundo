"use client";

import { useTranslations } from "next-intl";
import { isUnknownAmount } from "@/lib/pantry/stock";
import type { PantryItem } from "@/lib/pantry/types";

/** "250 / 500 г": what is left and the weight of the package, "?" = not known. */
export function GramsLeft({ item }: { item: PantryItem }) {
  const t = useTranslations("pantry");
  const { gramsLeft, packageGrams } = item;
  if (isUnknownAmount(item)) return packageGrams ? t("unknownOf", { package: packageGrams }) : "?";
  return packageGrams && gramsLeft <= packageGrams
    ? t("leftOf", { grams: gramsLeft, package: packageGrams })
    : t("left", { grams: gramsLeft });
}
