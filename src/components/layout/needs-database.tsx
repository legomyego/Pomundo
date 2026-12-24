"use client";

import { useTranslations } from "next-intl";

/** Shown while the database does not have the tables of the section yet. */
export function NeedsDatabase({ extended }: { extended: boolean | null }) {
  const t = useTranslations("sections");
  return <p className="text-muted-foreground text-sm break-words">{t(extended === null ? "checking" : "needsDatabase")}</p>;
}
