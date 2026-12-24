"use client";

import { useTranslations } from "next-intl";

type Props = {
  /** The database has answered. */
  known: boolean;
  /** The migration it lacks. */
  file?: string;
};

/** Shown while the database does not have the tables of the section yet. */
export function NeedsDatabase({ known, file = "20261223210000_weight_templates_expiry_plan.sql" }: Props) {
  const t = useTranslations("sections");
  return (
    <p className="text-muted-foreground text-sm break-words">{known ? t("needsDatabase", { file }) : t("checking")}</p>
  );
}
