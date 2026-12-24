"use client";

import { useState } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { Trash2 } from "lucide-react";
import { MeasurementsCard } from "@/components/body/measurements-card";
import { NeedsDatabase } from "@/components/layout/needs-database";
import { SectionHeader } from "@/components/layout/section-header";
import { SyncStatus } from "@/components/sync/sync-status";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SpendingCard } from "@/components/weight/spending-card";
import { WeightChart } from "@/components/weight/weight-chart";
import { addDays, fromDateKey } from "@/lib/dates";
import { parseNumber } from "@/lib/numbers";
import { canExtend } from "@/lib/store/data";
import { useAppData } from "@/lib/store/store";
import { weightActions } from "@/lib/weight/actions";
import { weightTrend } from "@/lib/weight/trend";
import { useToday } from "@/lib/use-today";

const RANGES = [30, 90, null] as const; // days, null = everything
const HISTORY = 10;
const MIN_KG = 30;
const MAX_KG = 400;

export function WeightView() {
  const t = useTranslations("weight");
  const td = useTranslations("diary");
  const format = useFormatter();
  const data = useAppData();
  const today = useToday();
  const [range, setRange] = useState<(typeof RANGES)[number]>(30);
  const [all, setAll] = useState(false);

  if (!data) return <p className="text-muted-foreground py-8 text-center text-sm">{td("loading")}</p>;
  if (!canExtend(data)) {
    return (
      <section className="space-y-4">
        <SectionHeader title={t("title")} />
        <NeedsDatabase known={data.extended !== null} />
      </section>
    );
  }

  const kg = (v: number, digits = 1) => format.number(v, { maximumFractionDigits: digits });
  const day = (key: string) => format.dateTime(fromDateKey(key), { day: "numeric", month: "long", year: "numeric" });
  const trend = weightTrend(data.weights);
  const points = range === null ? trend : trend.filter((p) => p.date > addDays(today, -range));
  const history = [...trend].reverse();
  const last = history[0];

  return (
    <section className="space-y-4">
      <SectionHeader title={t("title")} />

      <Card>
        <CardContent className="space-y-3">
          <WeightForm key={today} today={today} last={last?.kg ?? data.profile.weightKg} />
          <p className="text-muted-foreground text-xs">{t("hint")}</p>
        </CardContent>
      </Card>

      {trend.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>{t("chart")}</CardTitle>
            <div role="group" aria-label={t("range")} className="flex gap-1">
              {RANGES.map((r) => (
                <Button
                  key={r ?? "all"}
                  size="sm"
                  className="h-7 px-2 text-xs"
                  variant={r === range ? "secondary" : "ghost"}
                  aria-pressed={r === range}
                  onClick={() => setRange(r)}
                >
                  {r === null ? t("all") : t("days", { days: r })}
                </Button>
              ))}
            </div>
          </CardHeader>
          <CardContent>
            {points.length > 0 ? (
              <WeightChart key={range ?? "all"} points={points} />
            ) : (
              <p className="text-muted-foreground text-sm">{t("nothingInRange")}</p>
            )}
          </CardContent>
        </Card>
      )}

      <MeasurementsCard data={data} today={today} />

      <SpendingCard data={data} today={today} />

      {history.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>{t("history")}</CardTitle>
          </CardHeader>
          <CardContent>
            <ul className="divide-y text-sm">
              {(all ? history : history.slice(0, HISTORY)).map((w) => (
                <li key={w.id} className="flex items-center gap-3 py-1">
                  <span className="min-w-0 flex-1">{day(w.date)}</span>
                  <span className="font-medium tabular-nums">{t("kg", { kg: kg(w.kg, 2) })}</span>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="size-8"
                    aria-label={t("delete", { date: day(w.date) })}
                    onClick={() => weightActions.delete(w.id)}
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
          </CardContent>
        </Card>
      )}
      <p className="text-muted-foreground text-xs">{t("privacy")}</p>
      <SyncStatus className="text-center" />
    </section>
  );
}

function WeightForm({ today, last }: { today: string; last: number | null }) {
  const t = useTranslations("weight");
  const [value, setValue] = useState("");
  const [date, setDate] = useState(today);
  const [notice, setNotice] = useState<"saved" | "invalid" | null>(null);

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const kg = parseNumber(value);
    if (kg === null || !(kg >= MIN_KG && kg <= MAX_KG) || !date || date > today) {
      setNotice("invalid");
      return;
    }
    weightActions.save(date, kg);
    setValue("");
    setDate(today);
    setNotice("saved");
  }

  return (
    <form onSubmit={handleSubmit} className="grid gap-3">
      <div className="grid grid-cols-2 gap-3">
        <div className="grid gap-2">
          <Label htmlFor="weight-kg">{t("value")}</Label>
          <Input
            id="weight-kg"
            inputMode="decimal"
            autoComplete="off"
            placeholder={last === null ? undefined : String(last).replace(".", ",")}
            value={value}
            aria-invalid={notice === "invalid" || undefined}
            onChange={(e) => {
              setValue(e.target.value);
              setNotice(null);
            }}
          />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="weight-date">{t("date")}</Label>
          <Input
            id="weight-date"
            type="date"
            required
            max={today}
            value={date}
            onChange={(e) => setDate(e.target.value)}
          />
        </div>
      </div>
      <Button type="submit">{t("save")}</Button>
      {notice && (
        <p
          className={notice === "invalid" ? "text-destructive text-sm" : "text-sm"}
          role={notice === "invalid" ? "alert" : "status"}
        >
          {t(notice, { min: MIN_KG, max: MAX_KG })}
        </p>
      )}
    </form>
  );
}
