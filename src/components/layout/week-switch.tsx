"use client";

import { useFormatter, useTranslations } from "next-intl";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { addDays, fromDateKey, mondayOf, toDateKey } from "@/lib/dates";

type Props = { monday: string; onChange: (monday: string) => void };

/** "15 – 21 декабря" with arrows. A tap on the dates returns to the current week. */
export function WeekSwitch({ monday, onChange }: Props) {
  const t = useTranslations("sections");
  const format = useFormatter();
  const current = mondayOf(toDateKey(new Date()));
  return (
    <div className="flex items-center justify-between">
      <Button variant="ghost" size="icon" aria-label={t("prevWeek")} onClick={() => onChange(addDays(monday, -7))}>
        <ChevronLeft />
      </Button>
      <button type="button" className="text-center" onClick={() => onChange(current)}>
        <span className="block font-medium">
          {format.dateTimeRange(fromDateKey(monday), fromDateKey(addDays(monday, 6)), { day: "numeric", month: "long" })}
        </span>
        {monday === current && <span className="text-muted-foreground block text-xs">{t("thisWeek")}</span>}
      </button>
      <Button variant="ghost" size="icon" aria-label={t("nextWeek")} onClick={() => onChange(addDays(monday, 7))}>
        <ChevronRight />
      </Button>
    </div>
  );
}
