"use client";

import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";

type Props = {
  /** The package was opened before: what is left may stay unknown. */
  opened: boolean;
  /** The food was just eaten from it, so the question is about the time before. */
  past?: boolean;
  onChange: (opened: boolean) => void;
};

/** Whether the package at home is full. */
export function PackageState({ opened, past = false, onChange }: Props) {
  const t = useTranslations("home");
  return (
    <div className="grid gap-2">
      <div role="group" aria-label={t(past ? "packageWas" : "packageIs")} className="flex items-center gap-2">
        {past && <span className="text-sm">{t("packageWas")}</span>}
        {[false, true].map((value) => (
          <Button
            key={String(value)}
            type="button"
            size="sm"
            className="flex-1"
            variant={value === opened ? "default" : "outline"}
            aria-pressed={value === opened}
            onClick={() => onChange(value)}
          >
            {t(value ? "opened" : "full")}
          </Button>
        ))}
      </div>
      {opened && <p className="text-muted-foreground text-xs">{t("openedHint")}</p>}
    </div>
  );
}
