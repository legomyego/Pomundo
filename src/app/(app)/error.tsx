"use client";

import { useEffect } from "react";
import { useTranslations } from "next-intl";
import { ReportDialog } from "@/components/problems/report-dialog";
import { Button } from "@/components/ui/button";
import { reportError } from "@/lib/problems/report";

/** Shown instead of a screen that broke. The menu below keeps working. */
export default function ScreenError({ error, retry }: { error: unknown; retry: () => void }) {
  const t = useTranslations("problems");
  useEffect(() => reportError("screen", error), [error]);

  return (
    <section className="space-y-4 py-8" role="alert">
      <h1 className="text-2xl font-semibold">{t("screenTitle")}</h1>
      <p className="text-muted-foreground">{t("screenText")}</p>
      <div className="grid gap-2">
        <Button onClick={() => retry()}>{t("retry")}</Button>
        <ReportDialog />
      </div>
    </section>
  );
}
