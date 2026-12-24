"use client";

import { useState } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { useMacroLine } from "@/components/diary/macro-line";
import { fromDateKey } from "@/lib/dates";
import type { WeekDay } from "@/lib/diary/week";
import { cn } from "@/lib/utils";

const WIDTH = 360;
const HEIGHT = 170;
const PLOT = { left: 4, right: 4, top: 22, bottom: 22 };
const BAR = 24;

/** Column with a rounded top and a flat bottom. */
function column(x: number, y: number, bottom: number): string {
  const r = Math.min(4, bottom - y);
  return `M${x},${bottom}V${y + r}q0,${-r} ${r},${-r}h${BAR - 2 * r}q${r},0 ${r},${r}V${bottom}z`;
}

/** Calories of the seven days next to the target. A tap on a day shows its КБЖУ. */
export function WeekChart({ days, target }: { days: WeekDay[]; target: number }) {
  const t = useTranslations("week");
  const td = useTranslations("diary");
  const format = useFormatter();
  const line = useMacroLine();
  const [picked, setPicked] = useState<string | null>(null);

  const max = Math.max(target, ...days.map((d) => d.totals?.kcal ?? 0));
  const bottom = HEIGHT - PLOT.bottom;
  const y = (kcal: number) => bottom - (kcal / max) * (bottom - PLOT.top);
  const slot = (WIDTH - PLOT.left - PLOT.right) / days.length;
  const n = (v: number) => format.number(v, { maximumFractionDigits: 0 });
  const day = (date: string) => format.dateTime(fromDateKey(date), { weekday: "long", day: "numeric", month: "long" });
  const text = (d: WeekDay) => (d.totals ? line(d.totals) : t("nothing"));
  const shown = days.find((d) => d.date === picked);

  return (
    <div className="space-y-2">
      <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} className="w-full" role="group" aria-label={t("byDay")}>
        <line x1={PLOT.left} x2={WIDTH - PLOT.right} y1={bottom} y2={bottom} className="stroke-border" />
        {days.map((d, i) => {
          const middle = PLOT.left + slot * (i + 0.5);
          const kcal = d.totals?.kcal ?? 0;
          return (
            <g
              key={d.date}
              role="button"
              tabIndex={0}
              aria-pressed={d.date === picked}
              aria-label={`${day(d.date)}: ${text(d)}`}
              className="group cursor-pointer outline-none"
              onClick={() => setPicked(d.date)}
              onKeyDown={(e) => {
                if (e.key !== "Enter" && e.key !== " ") return;
                e.preventDefault();
                setPicked(d.date);
              }}
            >
              <rect
                x={PLOT.left + slot * i + 1}
                width={slot - 2}
                height={HEIGHT}
                rx={6}
                className={cn("group-focus-visible:fill-accent fill-transparent", d.date === picked && "fill-accent")}
              />
              {kcal > 0 && (
                <path
                  d={column(middle - BAR / 2, y(kcal), bottom)}
                  className={d.over ? "fill-destructive" : d.status === "counted" ? "fill-primary" : "fill-primary/40"}
                />
              )}
              <text x={middle} y={HEIGHT - 6} textAnchor="middle" className="fill-muted-foreground text-[11px]">
                {format.dateTime(fromDateKey(d.date), { weekday: "short" })}
              </text>
            </g>
          );
        })}
        <line
          x1={PLOT.left}
          x2={WIDTH - PLOT.right}
          y1={y(target)}
          y2={y(target)}
          strokeWidth={1.5}
          strokeDasharray="6 4"
          className="stroke-muted-foreground pointer-events-none"
        />
        {/* Over the target line, with an outline that keeps the number readable where they meet. */}
        {days.map((d, i) =>
          d.totals ? (
            <text
              key={d.date}
              x={PLOT.left + slot * (i + 0.5)}
              y={y(d.totals.kcal) - 6}
              textAnchor="middle"
              strokeWidth={4}
              paintOrder="stroke"
              aria-hidden
              className="fill-foreground stroke-card pointer-events-none text-[11px]"
            >
              {n(d.totals.kcal)}
            </text>
          ) : null,
        )}
      </svg>
      <p className="text-muted-foreground text-xs">{t("legend", { kcal: n(target) })}</p>
      <p className="min-h-10 text-sm" aria-live="polite">
        {shown ? (
          <>
            <span className="block font-medium first-letter:uppercase">{day(shown.date)}</span>
            <span className="tabular-nums">{text(shown)}</span>
            {shown.status === "today" && <span className="text-muted-foreground"> · {td("today").toLowerCase()}</span>}
          </>
        ) : (
          <span className="text-muted-foreground">{t("tap")}</span>
        )}
      </p>
    </div>
  );
}
