"use client";

import { useMemo } from "react";
import { useTranslations } from "next-intl";
import type { StateWords } from "./search";

/** The same object on every render: the search remembers what it has prepared for it. */
export function useStateWords(): StateWords {
  const t = useTranslations("food");
  return useMemo(() => ({ raw: t("stateWords.raw"), dry: t("stateWords.dry"), cooked: t("stateWords.cooked") }), [t]);
}
