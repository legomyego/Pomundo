"use client";

import type { CSSProperties, ReactNode } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { DayFruit } from "@/components/diary/day-fruit";
import { deviation, type Macros } from "@/lib/nutrition";

const ROWS = ["protein", "fat", "carbs"] as const;

/** The components inside use the common colour names; on the green field they need lighter ones. */
const ON_HERO = {
  "--muted-foreground": "var(--hero-muted)",
  "--primary": "var(--fruit)",
  "--destructive": "var(--fruit)",
} as CSSProperties;

type Props = {
  eaten: Macros;
  target: Macros;
  /** The date with its arrows. */
  header: ReactNode;
  children?: ReactNode;
};

/** The top of the diary: what is left for the day. Reaches the edges of the screen. */
export function DaySummary({ eaten, target, header, children }: Props) {
  const t = useTranslations("diary");
  const format = useFormatter();
  const n = (v: number) => format.number(v, { maximumFractionDigits: 0 });
  const share = (key: keyof Macros) => (target[key] > 0 ? eaten[key] / target[key] : 0);
  const over = deviation(eaten, target);
  const kcalOver = Math.round(over.kcal);

  return (
    <section
      className="bg-hero text-hero-foreground -mx-4 -mt-[max(1rem,env(safe-area-inset-top))] space-y-4 rounded-b-[1.75rem] px-4 pt-[max(1rem,env(safe-area-inset-top))] pb-5"
      style={ON_HERO}
      aria-label={t("summary")}
    >
      {header}
      <div className="flex items-center gap-4">
        <DayFruit share={share("kcal")} label={t("eatenShare", { percent: n(share("kcal") * 100) })} />
        <div className="min-w-0 flex-1 space-y-2.5">
          <p>
            <span className="block text-[2.125rem] leading-none font-bold">{n(Math.abs(kcalOver))}</span>
            <span className="text-hero-muted block pt-1 text-sm tabular-nums">
              {t(kcalOver > 0 ? "kcalOver" : "kcalLeft", { target: n(target.kcal) })}
            </span>
          </p>
          {ROWS.map((key) => (
            <div key={key} className="space-y-1">
              <div className="flex justify-between gap-2 text-[0.8125rem]">
                <span className="truncate">{t(key)}</span>
                <span className="text-hero-muted whitespace-nowrap tabular-nums">
                  {n(eaten[key])} / {n(target[key])} {t("grams")}
                  {Math.round(over[key]) > 0 && (
                    <span className="text-fruit font-semibold"> +{n(Math.round(over[key]))}</span>
                  )}
                </span>
              </div>
              <div className="bg-hero-foreground/20 h-1.5 overflow-hidden rounded-full" aria-hidden>
                <div className="bg-fruit h-full rounded-full" style={{ width: `${Math.min(share(key), 1) * 100}%` }} />
              </div>
            </div>
          ))}
        </div>
      </div>
      {children}
    </section>
  );
}
