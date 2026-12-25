"use client";

import { useFormatter, useTranslations } from "next-intl";
import { Stepper } from "@/components/layout/stepper";
import { addDays, fromDateKey, mondayOf } from "@/lib/dates";
import { useToday } from "@/lib/use-today";

type Props = { monday: string; onChange: (monday: string) => void };

/** "15 – 21 декабря" with arrows. A tap on the dates returns to the current week. */
export function WeekSwitch({ monday, onChange }: Props) {
  const t = useTranslations("sections");
  const format = useFormatter();
  const current = mondayOf(useToday());
  return (
    <Stepper
      back={{ label: t("prevWeek"), onClick: () => onChange(addDays(monday, -7)) }}
      forward={{ label: t("nextWeek"), onClick: () => onChange(addDays(monday, 7)) }}
    >
      <button type="button" className="text-center" onClick={() => onChange(current)}>
        <span className="block font-medium">
          {format.dateTimeRange(fromDateKey(monday), fromDateKey(addDays(monday, 6)), {
            day: "numeric",
            month: "long",
          })}
        </span>
        {monday === current && <span className="text-muted-foreground block text-xs">{t("thisWeek")}</span>}
      </button>
    </Stepper>
  );
}
