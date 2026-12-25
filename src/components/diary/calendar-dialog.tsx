"use client";

import { useMemo, useState } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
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
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent closeLabel={t("close")} onOpenAutoFocus={(e) => e.preventDefault()}>
        <DialogHeader>
          <DialogTitle className="pr-6 leading-tight">{t("pickDay")}</DialogTitle>
          <DialogDescription>{t("pickDayHint")}</DialogDescription>
        </DialogHeader>
        <Calendar {...props} />
      </DialogContent>
    </Dialog>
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
      <div className="flex items-center justify-between">
        <Button variant="ghost" size="icon" aria-label={t("prevMonth")} onClick={() => setMonth(addMonths(month, -1))}>
          <ChevronLeft />
        </Button>
        <p className="font-medium" aria-live="polite">
          {format.dateTime(fromDateKey(month), { month: "long", year: "numeric" }).replace(/^./, (c) => c.toUpperCase())}
        </p>
        <Button variant="ghost" size="icon" aria-label={t("nextMonth")} onClick={() => setMonth(nextMonth)}>
          <ChevronRight />
        </Button>
      </div>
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
              className={cn("relative h-10 min-w-0 px-0 tabular-nums", day === today && "ring-primary ring-1 ring-inset")}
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
                <span className="absolute bottom-1 left-1/2 size-1 -translate-x-1/2 rounded-full bg-current" aria-hidden />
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
