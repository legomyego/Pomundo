"use client";

import { useTranslations } from "next-intl";
import { Notice } from "@/components/layout/notice";
import { Button } from "@/components/ui/button";

/** Says that the form holds what was typed before and not saved. Without it that looks like saved data. */
export function DraftNote({ onReset }: { onReset: () => void }) {
  const t = useTranslations("drafts");
  return (
    <Notice
      action={
        <Button type="button" variant="outline" size="sm" className="shrink-0" onClick={onReset}>
          {t("reset")}
        </Button>
      }
    >
      {t("restored")}
    </Notice>
  );
}
