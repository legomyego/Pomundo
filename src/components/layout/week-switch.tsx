"use client";

import { useFormatter, useTranslations } from "next-intl";
import { Stepper } from "@/components/layout/stepper";
import { fromDateKey } from "@/lib/dates";
import { periodOf, rangeOf, shiftPeriod, type Period, type Range } from "@/lib/diary/period";
import { useToday } from "@/lib/use-today";

type RangeStyle = { month: "long" | "short"; year?: "numeric" };

/** "15 – 21 декабря". */
export function useRangeName(): (range: Range, style?: RangeStyle) => string {
  const format = useFormatter();
  return ({ from, to }, style = { month: "long" }) =>
    from === to
      ? format.dateTime(fromDateKey(from), { day: "numeric", ...style })
      : format.dateTimeRange(fromDateKey(from), fromDateKey(to), { day: "numeric", ...style });
}

type PeriodProps = {
  period: Period;
  onChange: (period: Period) => void;
  /** Stops at the current period. */
  past?: boolean;
};

/** A week, month or year with arrows. A tap on its name returns to the current one. */
export function PeriodSwitch({ period, onChange, past }: PeriodProps) {
  const t = useTranslations("sections");
  const format = useFormatter();
  const rangeName = useRangeName();
  const { unit, start } = period;
  const current = periodOf(unit, useToday());
  const name = {
    week: () => rangeName(rangeOf(period)),
    month: () => format.dateTime(fromDateKey(start), { month: "long", year: "numeric" }),
    year: () => String(fromDateKey(start).getFullYear()),
  }[unit]();
  return (
    <Stepper
      back={{ label: t("prevPeriod", { unit }), onClick: () => onChange(shiftPeriod(period, -1)) }}
      forward={{
        label: t("nextPeriod", { unit }),
        onClick: () => onChange(shiftPeriod(period, 1)),
        disabled: past && start >= current.start,
      }}
    >
      <button type="button" className="text-center" onClick={() => onChange(current)}>
        <span className="block font-medium first-letter:uppercase">{name}</span>
        {start === current.start && (
          <span className="text-muted-foreground block text-xs">{t("thisPeriod", { unit })}</span>
        )}
      </button>
    </Stepper>
  );
}

type Props = { monday: string; onChange: (monday: string) => void };

export function WeekSwitch({ monday, onChange }: Props) {
  return <PeriodSwitch period={{ unit: "week", start: monday }} onChange={(p) => onChange(p.start)} />;
}
