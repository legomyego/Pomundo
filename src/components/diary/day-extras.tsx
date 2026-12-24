"use client";

import { useMemo } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { dayExtras, EXTRAS, FIBER_MIN_GRAMS, freeSugarLimit, SALT_MAX_GRAMS } from "@/lib/diary/extras";
import type { DiaryEntry } from "@/lib/diary/types";
import { useFoodIndex } from "@/lib/foods/all-foods";
import type { AppData } from "@/lib/store/data";
import { cn } from "@/lib/utils";

/** Below this the sum misses too much of the day to be shown without a warning. */
const GOOD_COVERAGE = 0.9;

type Props = { data: AppData; entries: DiaryEntry[]; targetKcal: number };

/** Fibre, salt and sugar of the day next to what WHO and EFSA advise. */
export function DayExtras({ data, entries, targetKcal }: Props) {
  const t = useTranslations("extras");
  const format = useFormatter();
  const foods = useFoodIndex(data);
  const extras = useMemo(
    () => dayExtras(entries, foods, new Map([...data.planRecipes, ...data.recipes].map((r) => [r.id, r]))),
    [entries, foods, data.recipes, data.planRecipes],
  );
  if (entries.length === 0) return null;

  const n = (v: number, digits = 0) => format.number(v, { maximumFractionDigits: digits });
  const advice = {
    fiber: t("atLeast", { grams: FIBER_MIN_GRAMS }),
    salt: t("atMost", { grams: SALT_MAX_GRAMS }),
    sugar: t("total"),
  };

  return (
    <details className="text-sm">
      <summary className="text-primary cursor-pointer">{t("title")}</summary>
      <div className="mt-2 space-y-2">
        <dl className="space-y-1">
          {EXTRAS.map((key) => {
            const { grams, coverage } = extras[key];
            return (
              <div key={key} className="flex items-baseline justify-between gap-2">
                <dt>{t(key)}</dt>
                <dd className="text-right tabular-nums">
                  {coverage === 0 ? (
                    <span className="text-muted-foreground">{t("unknown")}</span>
                  ) : (
                    <>
                      <span className={cn(key === "salt" && grams > SALT_MAX_GRAMS && "text-destructive")}>
                        {t("grams", { grams: n(grams, key === "salt" ? 1 : 0) })}
                      </span>
                      <span className="text-muted-foreground"> · {advice[key]}</span>
                      {coverage < GOOD_COVERAGE && (
                        <span className="text-muted-foreground block text-xs">
                          {t("coverage", { percent: n(coverage * 100) })}
                        </span>
                      )}
                    </>
                  )}
                </dd>
              </div>
            );
          })}
        </dl>
        <p className="text-muted-foreground text-xs">
          {t("hint", { grams: n(freeSugarLimit(targetKcal)) })}{" "}
          <a
            className="underline"
            href="https://www.who.int/news-room/fact-sheets/detail/healthy-diet"
            target="_blank"
            rel="noreferrer"
          >
            {t("source")}
          </a>
        </p>
      </div>
    </details>
  );
}
