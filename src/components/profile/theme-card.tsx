"use client";

import { useTranslations } from "next-intl";
import { Card, CardContent } from "@/components/ui/card";
import { setTheme, useTheme } from "@/lib/theme";
import { THEMES } from "@/lib/theme-script";

export function ThemeCard() {
  const t = useTranslations("look");
  const theme = useTheme();
  return (
    <Card className="py-1">
      <CardContent>
        <fieldset className="divide-y">
          <legend className="sr-only">{t("theme")}</legend>
          {THEMES.map((value) => (
            <label key={value} className="flex min-h-12 cursor-pointer items-center gap-3">
              <input
                type="radio"
                name="theme"
                className="accent-primary size-5"
                checked={theme === value}
                onChange={() => setTheme(value)}
              />
              {t(`themes.${value}`)}
            </label>
          ))}
        </fieldset>
      </CardContent>
    </Card>
  );
}
