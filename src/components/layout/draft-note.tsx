"use client";

import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";

/** Says that the form holds what was typed before and not saved. Without it that looks like saved data. */
export function DraftNote({ onReset }: { onReset: () => void }) {
  const t = useTranslations("drafts");
  return (
    <div className="bg-muted flex items-center justify-between gap-2 rounded-md px-3 py-2 text-sm" role="status">
      <p className="min-w-0">{t("restored")}</p>
      <Button type="button" variant="outline" size="sm" className="shrink-0" onClick={onReset}>
        {t("reset")}
      </Button>
    </div>
  );
}
