"use client";

import { useState } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { daysBetween, fromDateKey } from "@/lib/dates";
import type { TrendPoint } from "@/lib/weight/trend";

const WIDTH = 360;
const HEIGHT = 190;
const PLOT = { left: 34, right: 10, top: 10, bottom: 24 };

/** Round numbers that cover the weights, three to six of them. */
function ticks(min: number, max: number): number[] {
  const step = [0.5, 1, 2, 5, 10, 20, 50].find((s) => (max - min) / s <= 4) ?? 100;
  const from = Math.floor(min / step) * step;
  const count = Math.max(Math.ceil((max - from) / step), 1);
  return Array.from({ length: count + 1 }, (_, i) => from + i * step);
}

/** Weighings as dots and their trend as a line. The day under the finger is written out above. */
export function WeightChart({ points }: { points: TrendPoint[] }) {
  const t = useTranslations("weight");
  const format = useFormatter();
  const [picked, setPicked] = useState<number | null>(null);

  const values = points.flatMap((p) => [p.kg, p.trend]);
  const marks = ticks(Math.min(...values), Math.max(...values));
  const [low, high] = [marks[0], marks.at(-1)!];
  const first = points[0];
  const span = Math.max(daysBetween(first.date, points.at(-1)!.date), 1);
  const x = (date: string) =>
    PLOT.left + (points.length === 1 ? 0.5 : daysBetween(first.date, date) / span) * (WIDTH - PLOT.left - PLOT.right);
  const y = (kg: number) => PLOT.top + ((high - kg) / (high - low)) * (HEIGHT - PLOT.top - PLOT.bottom);

  const index = Math.min(picked ?? points.length - 1, points.length - 1);
  const shown = points[index];
  const kg = (v: number, digits: number) => t("kg", { kg: format.number(v, { maximumFractionDigits: digits }) });
  const date = (key: string) => format.dateTime(fromDateKey(key), { day: "numeric", month: "short" });

  function pick(e: React.PointerEvent<SVGSVGElement>) {
    const box = e.currentTarget.getBoundingClientRect();
    const at = ((e.clientX - box.left) / box.width) * WIDTH;
    let nearest = 0;
    points.forEach((p, i) => {
      if (Math.abs(x(p.date) - at) < Math.abs(x(points[nearest].date) - at)) nearest = i;
    });
    setPicked(nearest);
  }

  function handleKey(e: React.KeyboardEvent) {
    const move = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
    if (!move) return;
    e.preventDefault();
    setPicked(Math.min(Math.max(index + move, 0), points.length - 1));
  }

  return (
    <div className="space-y-2">
      <p className="text-sm" aria-live="polite">
        <span className="text-2xl font-semibold">{kg(shown.trend, 1)}</span>
        <span className="text-muted-foreground"> {t("trendOn", { date: date(shown.date) })}</span>
        <span className="text-muted-foreground block">{t("onScales", { kg: kg(shown.kg, 2) })}</span>
      </p>
      <svg
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        className="focus-visible:ring-ring/50 w-full touch-pan-y rounded outline-none focus-visible:ring-[3px]"
        role="img"
        aria-label={t("chartLabel", {
          from: kg(first.trend, 1),
          to: kg(points.at(-1)!.trend, 1),
          start: date(first.date),
          end: date(points.at(-1)!.date),
        })}
        tabIndex={0}
        onPointerDown={pick}
        onPointerMove={pick}
        onKeyDown={handleKey}
      >
        {marks.map((m) => (
          <g key={m}>
            <line x1={PLOT.left} x2={WIDTH - PLOT.right} y1={y(m)} y2={y(m)} className="stroke-border" />
            <text x={PLOT.left - 6} y={y(m) + 4} textAnchor="end" className="fill-muted-foreground text-[11px] tabular-nums">
              {format.number(m, { maximumFractionDigits: 1 })}
            </text>
          </g>
        ))}
        <text x={x(first.date)} y={HEIGHT - 6} textAnchor={points.length === 1 ? "middle" : "start"} className="fill-muted-foreground text-[11px]">
          {date(first.date)}
        </text>
        {points.length > 1 && (
          <text x={WIDTH - PLOT.right} y={HEIGHT - 6} textAnchor="end" className="fill-muted-foreground text-[11px]">
            {date(points.at(-1)!.date)}
          </text>
        )}
        <line
          x1={x(shown.date)}
          x2={x(shown.date)}
          y1={PLOT.top}
          y2={HEIGHT - PLOT.bottom}
          className="stroke-muted-foreground/50"
        />
        {points.map((p) => (
          <circle key={p.id} cx={x(p.date)} cy={y(p.kg)} r={2.5} className="fill-muted-foreground/60" />
        ))}
        <polyline
          points={points.map((p) => `${x(p.date)},${y(p.trend)}`).join(" ")}
          fill="none"
          strokeWidth={2}
          strokeLinejoin="round"
          strokeLinecap="round"
          className="stroke-primary"
        />
        <circle cx={x(shown.date)} cy={y(shown.trend)} r={4.5} strokeWidth={2} className="fill-primary stroke-card" />
      </svg>
      <p className="text-muted-foreground flex gap-4 text-xs">
        <span className="flex items-center gap-1.5">
          <span className="bg-primary h-0.5 w-4 rounded" aria-hidden />
          {t("legendTrend")}
        </span>
        <span className="flex items-center gap-1.5">
          <span className="bg-muted-foreground/60 size-1.5 rounded-full" aria-hidden />
          {t("legendScales")}
        </span>
      </p>
    </div>
  );
}
