"use client";

import { useMemo, useState } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { AppDialog } from "@/components/layout/app-dialog";
import { Stepper } from "@/components/layout/stepper";
import { Button } from "@/components/ui/button";
import { addDays, addMonths, fromDateKey, mondayOf } from "@/lib/dates";
import type { DiaryEntry } from "@/lib/diary/types";
import { cn } from "@/lib/utils";

type FormProps = {
  /** The day that is open now. */
  date: string;
  today: string;
  entries: DiaryEntry[];
  onPick: (date: string) => void;
};

/** Opens any day of the diary. */
export function CalendarDialog({ open, onClose, ...props }: FormProps & { open: boolean; onClose: () => void }) {
  const t = useTranslations("diary");
  return (
    <AppDialog open={open} onClose={onClose} title={t("pickDay")} hint={t("pickDayHint")} noFocus>
      <Calendar {...props} />
    </AppDialog>
  );
}

function Calendar({ date, today, entries, onPick }: FormProps) {
  const t = useTranslations("diary");
  const format = useFormatter();
  const [month, setMonth] = useState(() => addMonths(date, 0));
  const recorded = useMemo(() => new Set(entries.map((e) => e.date)), [entries]);

  // "пн", "Mon", but one letter for the Latvian "Ceturtd.", which is wider than the column.
  const weekday = (day: string) => {
    const short = format.dateTime(fromDateKey(day), { weekday: "short" });
    return short.length <= 3 ? short : format.dateTime(fromDateKey(day), { weekday: "narrow" });
  };

  const nextMonth = addMonths(month, 1);
  const days: string[] = [];
  for (let day = mondayOf(month); day < nextMonth || days.length % 7 !== 0; day = addDays(day, 1)) days.push(day);

  return (
    <div className="grid min-w-0 gap-3">
      <Stepper
        back={{ label: t("prevMonth"), onClick: () => setMonth(addMonths(month, -1)) }}
        forward={{ label: t("nextMonth"), onClick: () => setMonth(nextMonth) }}
      >
        <p className="font-medium" aria-live="polite">
          {format
            .dateTime(fromDateKey(month), { month: "long", year: "numeric" })
            .replace(/^./, (c) => c.toUpperCase())}
        </p>
      </Stepper>
      <div className="grid grid-cols-7 gap-1 text-center">
        {days.slice(0, 7).map((day) => (
          <span key={day} className="text-muted-foreground text-xs">
            {weekday(day)}
          </span>
        ))}
        {days.map((day) =>
          day < month || day >= nextMonth ? (
            <span key={day} />
          ) : (
            <Button
              key={day}
              variant={day === date ? "default" : "ghost"}
              className={cn(
                "relative h-10 min-w-0 px-0 tabular-nums",
                day === today && "ring-primary ring-1 ring-inset",
              )}
              aria-label={
                format.dateTime(fromDateKey(day), { day: "numeric", month: "long" }) +
                (recorded.has(day) ? `, ${t("hasEntries")}` : "")
              }
              aria-pressed={day === date}
              aria-current={day === today ? "date" : undefined}
              onClick={() => onPick(day)}
            >
              {fromDateKey(day).getDate()}
              {recorded.has(day) && (
                <span
                  className="absolute bottom-1 left-1/2 size-1 -translate-x-1/2 rounded-full bg-current"
                  aria-hidden
                />
              )}
            </Button>
          ),
        )}
      </div>
      <Button variant="outline" onClick={() => onPick(today)}>
        {t("today")}
      </Button>
    </div>
  );
}
