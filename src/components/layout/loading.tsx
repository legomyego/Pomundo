"use client";

import { useTranslations } from "next-intl";

/** Until the browser copy of the data is read. */
export function Loading() {
  const t = useTranslations("diary");
  return <p className="text-muted-foreground py-8 text-center text-sm">{t("loading")}</p>;
}
