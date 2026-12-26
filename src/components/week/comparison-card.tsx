"use client";

import { useFormatter, useTranslations } from "next-intl";
import { MACRO_FIELDS } from "@/components/diary/macro-inputs";
import { useRangeName } from "@/components/layout/week-switch";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { fromDateKey } from "@/lib/dates";
import type { Range, Unit } from "@/lib/diary/period";
import { MIN_COMPARED, type Comparison, type Side } from "@/lib/diary/week";

type Row = { label: string; now: string; before: string; change?: string };

/** The period next to the one before it, in averages and shares, so that their lengths do not matter. */
export function ComparisonCard({ unit, comparison }: { unit: Unit; comparison: Comparison }) {
  const t = useTranslations("week");
  const td = useTranslations("diary");
  const format = useFormatter();
  const rangeName = useRangeName();
  const stretch = (range: Range) => rangeName(range, { month: "long", ...(unit === "year" && { year: "numeric" }) });
  const { ranges, now, before, enough } = comparison;

  const n = (v: number) => format.number(v, { maximumFractionDigits: 0 });
  const signed = (v: number, digits = 0) =>
    format.number(v, { maximumFractionDigits: digits, signDisplay: "exceptZero" });
  const column = (range: Range) => {
    if (unit === "week") return rangeName(range, { month: "short" });
    if (unit === "year") return String(fromDateKey(range.from).getFullYear());
    return format.dateTime(fromDateKey(range.from), { month: "long" });
  };

  /** "7 из 20", or per cent for a year, where the numbers are long and say little. */
  const share = (label: "overDays" | "fullDays", of: (side: Side) => [part: number, all: number]): Row => {
    if (unit !== "year") {
      const text = (side: Side) => t("of", { n: of(side)[0], all: of(side)[1] });
      return { label: t(label), now: text(now), before: text(before) };
    }
    const percent = (side: Side) => Math.round((of(side)[0] / of(side)[1]) * 100);
    const [a, b] = [percent(now), percent(before)];
    return { label: `${t(label)}, %`, now: n(a), before: n(b), change: signed(a - b) };
  };

  const rows = (a: NonNullable<Side["average"]>, b: NonNullable<Side["average"]>): Row[] => [
    ...MACRO_FIELDS.map(({ key, label, unit: measure }) => ({
      label: `${td(label)}, ${td(measure)}`,
      now: n(a[key]),
      before: n(b[key]),
      // Of the rounded numbers, so that the line adds up.
      change: signed(Math.round(a[key]) - Math.round(b[key])),
    })),
    share("overDays", (side) => [side.over, side.counted]),
    share("fullDays", (side) => [side.counted, side.days]),
    ...(now.weight !== null && before.weight !== null
      ? [{ label: t("weightRow"), now: signed(now.weight, 1), before: signed(before.weight, 1) }]
      : []),
  ];

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("compare", { unit })}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3 text-sm">
        {enough && now.average && before.average ? (
          <table className="w-full tabular-nums">
            <thead>
              <tr className="text-muted-foreground text-xs">
                <td />
                <th scope="col" className="pb-1 pl-2 text-right font-normal first-letter:uppercase">
                  {column(ranges.now)}
                </th>
                <th scope="col" className="pb-1 pl-2 text-right font-normal first-letter:uppercase">
                  {column(ranges.before)}
                </th>
                <th scope="col" className="pb-1 pl-2 text-right font-normal">
                  {t("change")}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {rows(now.average, before.average).map((r) => (
                <tr key={r.label}>
                  <th scope="row" className="py-2 text-left font-normal">
                    {r.label}
                  </th>
                  <td className="py-2 pl-2 text-right font-medium whitespace-nowrap">{r.now}</td>
                  <td className="py-2 pl-2 text-right whitespace-nowrap">{r.before}</td>
                  <td className="text-muted-foreground py-2 pl-2 text-right whitespace-nowrap">{r.change}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p>{t("notEnough", { min: MIN_COMPARED[unit], now: now.counted, before: before.counted })}</p>
        )}
        {ranges.cut && (
          <p className="text-muted-foreground text-xs">
            {t("cut", { unit, now: stretch(ranges.now), before: stretch(ranges.before) })}
          </p>
        )}
      </CardContent>
    </Card>
  );
}
