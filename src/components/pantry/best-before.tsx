"use client";

import { useFormatter, useTranslations } from "next-intl";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { fromDateKey } from "@/lib/dates";
import { pantryActions } from "@/lib/pantry/actions";
import { bestBefore, daysToExpiry, laterDates, SOON_DAYS } from "@/lib/pantry/expiry";
import type { PantryItem } from "@/lib/pantry/types";
import { cn } from "@/lib/utils";

/** "Годен до 25 декабря", louder when it is close. */
export function ExpiryNote({ item, today }: { item: PantryItem; today: string }) {
  const t = useTranslations("expiry");
  const format = useFormatter();
  const date = bestBefore(item);
  const days = daysToExpiry(item, today);
  if (date === null || days === null) return null;
  const text = format.dateTime(fromDateKey(date), { day: "numeric", month: "long" });
  return (
    <span className={cn("text-xs", days <= SOON_DAYS ? "text-destructive font-medium" : "text-muted-foreground")}>
      {days < 0 ? t("expired", { date: text }) : days === 0 ? t("today") : t("until", { date: text })}
    </span>
  );
}

/** The date of what has to be eaten first. Later purchases keep their own dates. */
export function BestBefore({ item }: { item: PantryItem }) {
  const t = useTranslations("expiry");
  const format = useFormatter();
  const later = laterDates(item);
  return (
    <div className="grid gap-2">
      <Label htmlFor="stock-date">{t("label")}</Label>
      <Input
        id="stock-date"
        type="date"
        value={bestBefore(item) ?? ""}
        onChange={(e) => pantryActions.setBestBefore(item, e.target.value || null)}
      />
      {later.length > 0 && (
        <p className="text-muted-foreground text-xs">
          {t("later", {
            dates: later.map((d) => format.dateTime(fromDateKey(d), { day: "numeric", month: "long" })).join(", "),
          })}
        </p>
      )}
    </div>
  );
}
