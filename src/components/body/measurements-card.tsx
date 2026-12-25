"use client";

import { useState } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { Trash2 } from "lucide-react";
import { DraftNote } from "@/components/layout/draft-note";
import { NeedsDatabase } from "@/components/layout/needs-database";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { measurementActions } from "@/lib/body/actions";
import { progress } from "@/lib/body/measurements";
import { BODY_PARTS, type BodyPart } from "@/lib/body/types";
import { fromDateKey } from "@/lib/dates";
import { useDraft } from "@/lib/drafts";
import { parseNumber } from "@/lib/numbers";
import { canTrack, type AppData } from "@/lib/store/data";
import { weightTrend } from "@/lib/weight/trend";

const MIN_CM = 10;
const MAX_CM = 300;
const HISTORY = 5;
const EMPTY = Object.fromEntries(BODY_PARTS.map((part) => [part, ""])) as Record<BodyPart, string>;

/** Waist and other measurements next to the weight: they change even when the scales stand still. */
export function MeasurementsCard({ data, today }: { data: AppData; today: string }) {
  const t = useTranslations("body");
  const format = useFormatter();
  const [all, setAll] = useState(false);
  const day = (key: string) => format.dateTime(fromDateKey(key), { day: "numeric", month: "long" });
  const signed = (v: number) => format.number(v, { maximumFractionDigits: 1, signDisplay: "exceptZero" });
  const cm = (v: number) => t("cm", { cm: format.number(v, { maximumFractionDigits: 1 }) });

  const parts = progress(data.measurements);
  const waist = parts.find((p) => p.part === "waist");
  // The weight over the same time as the waist.
  const weights = waist?.first
    ? weightTrend(data.weights).filter((w) => w.date >= waist.first!.date && w.date <= waist.last.date)
    : [];
  const history = [...data.measurements].sort((a, b) => b.date.localeCompare(a.date));

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("title")}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4 text-sm">
        {!canTrack(data) ? (
          <NeedsDatabase known={data.tracked !== null} file="20261224120000_water_measurements_diary_reminder.sql" />
        ) : (
          <>
            {parts.length > 0 && (
              <ul className="space-y-2">
                {parts.map(({ part, last, first }) => (
                  <li key={part} className="flex items-baseline justify-between gap-3">
                    <span>{t(`parts.${part}`)}</span>
                    <span className="text-right tabular-nums">
                      <span className="font-medium">{cm(last.cm)}</span>
                      {first && (
                        <span className="text-muted-foreground block text-xs">
                          {t("change", { change: signed(last.cm - first.cm), date: day(first.date) })}
                        </span>
                      )}
                    </span>
                  </li>
                ))}
              </ul>
            )}
            {weights.length > 1 && <p>{t("weight", { change: signed(weights.at(-1)!.trend - weights[0].trend) })}</p>}
            <MeasurementForm key={today} today={today} />
            {history.length > 0 && (
              <details>
                <summary className="cursor-pointer font-medium">{t("history")}</summary>
                <ul className="mt-2 divide-y">
                  {(all ? history : history.slice(0, HISTORY)).map((m) => (
                    <li key={m.id} className="flex items-center gap-3 py-1">
                      <span className="min-w-0 flex-1">
                        {day(m.date)}
                        <span className="text-muted-foreground block text-xs">
                          {BODY_PARTS.filter((p) => m[p] !== null)
                            .map((p) => `${t(`parts.${p}`)} ${cm(m[p]!)}`)
                            .join(", ")}
                        </span>
                      </span>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="size-8"
                        aria-label={t("delete", { date: day(m.date) })}
                        onClick={() => measurementActions.delete(m.id)}
                      >
                        <Trash2 />
                      </Button>
                    </li>
                  ))}
                </ul>
                {!all && history.length > HISTORY && (
                  <Button variant="link" size="sm" className="px-0" onClick={() => setAll(true)}>
                    {t("showAll", { count: history.length })}
                  </Button>
                )}
              </details>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}

function MeasurementForm({ today }: { today: string }) {
  const t = useTranslations("body");
  const draft = useDraft("measurements", { values: EMPTY, date: today });
  const { values, date } = draft.value;
  const [notice, setNotice] = useState<"saved" | "invalid" | null>(null);

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const typed = BODY_PARTS.flatMap((part): [BodyPart, number][] => {
      const cm = parseNumber(values[part]);
      return cm === null ? [] : [[part, Math.round(cm * 10) / 10]];
    });
    if (typed.length === 0 || !typed.every(([, cm]) => cm >= MIN_CM && cm <= MAX_CM) || !date || date > today) {
      setNotice("invalid");
      return;
    }
    measurementActions.save(date, Object.fromEntries(typed));
    draft.reset();
    setNotice("saved");
  }

  return (
    <form className="grid gap-3" onSubmit={handleSubmit}>
      <p className="text-muted-foreground text-xs">{t("hint")}</p>
      {draft.restored && <DraftNote onReset={draft.reset} />}
      <div className="grid grid-cols-2 items-end gap-3">
        {BODY_PARTS.map((part) => (
          <div key={part} className="grid gap-2">
            <Label htmlFor={`body-${part}`}>{t("partCm", { part: t(`parts.${part}`) })}</Label>
            <Input
              id={`body-${part}`}
              inputMode="decimal"
              autoComplete="off"
              value={values[part]}
              onChange={(e) => {
                draft.set((d) => ({ ...d, values: { ...d.values, [part]: e.target.value } }));
                setNotice(null);
              }}
            />
          </div>
        ))}
        <div className="grid gap-2">
          <Label htmlFor="body-date">{t("date")}</Label>
          <Input
            id="body-date"
            type="date"
            required
            max={today}
            value={date}
            onChange={(e) => draft.set((d) => ({ ...d, date: e.target.value }))}
          />
        </div>
      </div>
      <Button type="submit" variant="outline">
        {t("save")}
      </Button>
      {notice && (
        <p
          className={notice === "invalid" ? "text-destructive" : undefined}
          role={notice === "invalid" ? "alert" : "status"}
        >
          {t(notice, { min: MIN_CM, max: MAX_CM })}
        </p>
      )}
    </form>
  );
}
