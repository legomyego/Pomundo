"use client";

import { useFormatter, useTranslations } from "next-intl";
import { CalendarDays } from "lucide-react";
import { Stepper } from "@/components/layout/stepper";
import { addDays, fromDateKey } from "@/lib/dates";

type Props = { date: string; today: string; onDate: (date: string) => void; onOpenCalendar: () => void };

/** The day on the screen, with arrows. A tap on it opens the calendar. */
export function DayHeader({ date, today, onDate, onOpenCalendar }: Props) {
  const t = useTranslations("diary");
  const format = useFormatter();
  return (
    <Stepper
      back={{ label: t("prevDay"), onClick: () => onDate(addDays(date, -1)) }}
      forward={{ label: t("nextDay"), onClick: () => onDate(addDays(date, 1)) }}
    >
      <button type="button" className="rounded-lg px-3 text-center" onClick={onOpenCalendar}>
        <h1 className="text-xl font-bold">
          {date === today
            ? t("today")
            : format.dateTime(fromDateKey(date), { weekday: "long" }).replace(/^./, (c) => c.toUpperCase())}
        </h1>
        <p className="text-hero-muted flex items-center justify-center gap-1.5 text-sm">
          <CalendarDays className="size-4 shrink-0" aria-hidden />
          {format.dateTime(fromDateKey(date), { day: "numeric", month: "long", year: "numeric" })}
        </p>
        <span className="sr-only">{t("pickDay")}</span>
      </button>
    </Stepper>
  );
}
