"use client";

import { useState, type ReactNode } from "react";
import { useFormatter } from "next-intl";
import { cn } from "@/lib/utils";

const WIDTH = 360;
const HEIGHT = 170;
const PLOT = { left: 4, right: 4, top: 22, bottom: 22 };
const MAX_BAR = 24;
const MAX_NUMBERS = 12; // More columns than this are too narrow for numbers above them.

const TONES = { over: "fill-destructive", full: "fill-primary", pale: "fill-primary/40" };

export type ChartBar = {
  /** Date key. */
  key: string;
  kcal: number;
  tone: keyof typeof TONES;
  /** Under the column. */
  mark?: string;
  /** What a tap on the column shows. */
  title: string;
  text: ReactNode;
  /** The same for a screen reader. */
  spoken: string;
};

/** Column with a rounded top and a flat bottom. */
function column(x: number, y: number, bottom: number, width: number): string {
  const r = Math.min(4, bottom - y, width / 2);
  return `M${x},${bottom}V${y + r}q0,${-r} ${r},${-r}h${width - 2 * r}q${r},0 ${r},${r}V${bottom}z`;
}

type Props = { bars: ChartBar[]; target: number; label: string; legend: string; hint: string };

/** Calories of days or months next to the target. A tap on a column, or a finger moved over them, shows its КБЖУ. */
export function ResultsChart({ bars, target, label, legend, hint }: Props) {
  const format = useFormatter();
  const [picked, setPicked] = useState<string | null>(null);

  const max = Math.max(target, ...bars.map((b) => b.kcal));
  const bottom = HEIGHT - PLOT.bottom;
  const y = (kcal: number) => bottom - (kcal / max) * (bottom - PLOT.top);
  const slot = (WIDTH - PLOT.left - PLOT.right) / bars.length;
  const width = Math.min(MAX_BAR, slot * 0.72);
  const middle = (i: number) => PLOT.left + slot * (i + 0.5);
  const shown = bars.find((b) => b.key === picked);

  function pick(e: React.PointerEvent<SVGSVGElement>) {
    const box = e.currentTarget.getBoundingClientRect();
    const at = ((e.clientX - box.left) / box.width) * WIDTH;
    const i = Math.floor((at - PLOT.left) / slot);
    setPicked(bars[Math.min(Math.max(i, 0), bars.length - 1)].key);
  }

  return (
    <div className="space-y-2">
      <svg
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        className="w-full touch-pan-y"
        role="group"
        aria-label={label}
        onPointerDown={pick}
        onPointerMove={(e) => e.buttons > 0 && pick(e)}
      >
        <line x1={PLOT.left} x2={WIDTH - PLOT.right} y1={bottom} y2={bottom} className="stroke-border" />
        {bars.map((b, i) => (
          <g
            key={b.key}
            role="button"
            tabIndex={0}
            aria-pressed={b.key === picked}
            aria-label={`${b.title}: ${b.spoken}`}
            className="group cursor-pointer outline-none"
            onClick={() => setPicked(b.key)}
            onKeyDown={(e) => {
              if (e.key !== "Enter" && e.key !== " ") return;
              e.preventDefault();
              setPicked(b.key);
            }}
          >
            <rect
              x={PLOT.left + slot * i + 1}
              width={slot - 2}
              height={HEIGHT}
              rx={Math.min(6, slot / 4)}
              className={cn("group-focus-visible:fill-accent fill-transparent", b.key === picked && "fill-accent")}
            />
            {b.kcal > 0 && (
              <path d={column(middle(i) - width / 2, y(b.kcal), bottom, width)} className={TONES[b.tone]} />
            )}
            {b.mark && (
              <text x={middle(i)} y={HEIGHT - 6} textAnchor="middle" className="fill-muted-foreground text-[11px]">
                {b.mark}
              </text>
            )}
          </g>
        ))}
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
        {bars.length <= MAX_NUMBERS &&
          bars.map((b, i) =>
            b.kcal > 0 ? (
              <text
                key={b.key}
                x={middle(i)}
                y={y(b.kcal) - 6}
                textAnchor="middle"
                strokeWidth={4}
                paintOrder="stroke"
                aria-hidden
                className={cn(
                  "fill-foreground stroke-card pointer-events-none",
                  bars.length > 7 ? "text-[10px]" : "text-[11px]",
                )}
              >
                {format.number(b.kcal, { maximumFractionDigits: 0 })}
              </text>
            ) : null,
          )}
      </svg>
      <p className="text-muted-foreground text-xs">{legend}</p>
      <div className="min-h-10 text-sm" aria-live="polite">
        {shown ? (
          <>
            <p className="font-medium first-letter:uppercase">{shown.title}</p>
            <div className="tabular-nums">{shown.text}</div>
          </>
        ) : (
          <p className="text-muted-foreground">{hint}</p>
        )}
      </div>
    </div>
  );
}
