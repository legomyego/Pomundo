"use client";

import { useTransition } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Card, CardContent } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/select";
import { setLocale } from "@/i18n/actions";
import { LOCALES, type Locale } from "@/i18n/locales";
import { updateProfile } from "@/lib/profile/actions";

export function LanguageCard() {
  const t = useTranslations("language");
  const locale = useLocale();
  const [pending, startTransition] = useTransition();

  function choose(next: Locale) {
    updateProfile({ locale: next }); // For the reminders, which are written on the server.
    startTransition(() => setLocale(next));
  }

  return (
    <Card>
      <CardContent className="grid gap-2">
        <Label htmlFor="language">{t("title")}</Label>
        <NativeSelect
          id="language"
          value={locale}
          disabled={pending}
          onChange={(e) => choose(e.target.value as Locale)}
        >
          {Object.entries(LOCALES).map(([code, name]) => (
            <option key={code} value={code} lang={code}>
              {name}
            </option>
          ))}
        </NativeSelect>
      </CardContent>
    </Card>
  );
}
