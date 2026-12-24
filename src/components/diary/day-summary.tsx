"use client";

import type { ReactNode } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { deviation, type Macros } from "@/lib/nutrition";
import { cn } from "@/lib/utils";

const ROWS = [
  { key: "kcal", label: "calories", unit: "kcal" },
  { key: "protein", label: "protein", unit: "grams" },
  { key: "fat", label: "fat", unit: "grams" },
  { key: "carbs", label: "carbs", unit: "grams" },
] as const;

export function DaySummary({ eaten, target, children }: { eaten: Macros; target: Macros; children?: ReactNode }) {
  const t = useTranslations("diary");
  const format = useFormatter();
  const diff = deviation(eaten, target);
  const n = (v: number) => format.number(v, { maximumFractionDigits: 0 });
  const signed = (v: number) => {
    const r = Math.round(v);
    return r > 0 ? `+${n(r)}` : r < 0 ? `−${n(-r)}` : "0";
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("summary")}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        {ROWS.map(({ key, label, unit }) => (
          <div key={key} className="space-y-1">
            <div className="flex items-baseline justify-between text-sm">
              <span>{t(label)}</span>
              <span className="tabular-nums">
                {n(eaten[key])} / {n(target[key])} {t(unit)}
                <span
                  className={cn("ml-2", Math.round(diff[key]) > 0 ? "text-destructive" : "text-muted-foreground")}
                  title={t("deviation")}
                >
                  ({signed(diff[key])})
                </span>
              </span>
            </div>
            <Progress value={(eaten[key] / target[key]) * 100} aria-label={t(label)} />
          </div>
        ))}
        {children}
      </CardContent>
    </Card>
  );
}
