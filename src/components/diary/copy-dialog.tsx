"use client";

import { useState } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { StockChoice } from "@/components/diary/entry-amount";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/select";
import { addDays, fromDateKey, toDateKey } from "@/lib/dates";
import { copyEntries, planCopyStock } from "@/lib/diary/copy";
import type { DiaryEntry, MealSlot } from "@/lib/diary/types";
import { useFoodIndex } from "@/lib/foods/all-foods";
import type { StockPlan } from "@/lib/pantry/stock";
import type { AppData } from "@/lib/store/data";

/** Entries of one meal on one day. */
export type CopySource = { date: string; mealId: string; title: string; entries: DiaryEntry[] };

type Props = {
  data: AppData;
  source: CopySource | null;
  mealName: (meal: MealSlot) => string;
  onClose: () => void;
  onOpenDay: (date: string) => void;
};

/** Copies an entry or a whole meal to another day. It stays open, so that several days can be filled in a row. */
export function CopyDialog({ source, onClose, ...props }: Props) {
  const t = useTranslations("copy");
  return (
    <Dialog open={source !== null} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{t("title")}</DialogTitle>
          <DialogDescription className="line-clamp-3 break-words">{source?.title}</DialogDescription>
        </DialogHeader>
        {source && <CopyForm {...props} source={source} onClose={onClose} />}
      </DialogContent>
    </Dialog>
  );
}

function CopyForm({ data, source, mealName, onClose, onOpenDay }: Props & { source: CopySource }) {
  const t = useTranslations("copy");
  const td = useTranslations("diary");
  const ts = useTranslations("stock");
  const format = useFormatter();
  const foods = useFoodIndex(data);
  const today = toDateKey(new Date());
  const [date, setDate] = useState(source.date === today ? addDays(today, 1) : today);
  const [mealId, setMealId] = useState(source.mealId);
  const [fromStock, setFromStock] = useState(true);
  const [copied, setCopied] = useState<{ date: string; meal: string } | null>(null);

  const days = [
    { key: addDays(today, -1), label: t("yesterday") },
    { key: today, label: td("today") },
    { key: addDays(today, 1), label: t("tomorrow") },
  ].filter((d) => d.key !== source.date);
  const dayText = (key: string) => format.dateTime(fromDateKey(key), { weekday: "short", day: "numeric", month: "short" });
  const stock = stockLines(planCopyStock(source.entries, data, foods));
  const samePlace = date === source.date && mealId === source.mealId;

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const meal = data.meals.find((m) => m.id === mealId) ?? data.meals[0];
    copyEntries(source.entries, { date, mealId, fromStock }, foods);
    setCopied({ date, meal: meal ? mealName(meal) : "" });
    // A second tap must not add the same food twice.
    setDate("");
  }

  return (
    <form className="grid min-w-0 gap-4" onSubmit={handleSubmit}>
      {copied && (
        <div className="bg-muted flex items-center gap-2 rounded-md px-3 py-2 text-sm">
          <p className="min-w-0 flex-1 break-words" role="status">
            {t("done", { day: dayText(copied.date), meal: copied.meal })}
          </p>
          <Button type="button" variant="outline" size="sm" onClick={() => onOpenDay(copied.date)}>
            {t("open")}
          </Button>
        </div>
      )}
      <div className="flex gap-2">
        {days.map((d) => (
          <Button
            key={d.key}
            type="button"
            variant={d.key === date ? "default" : "outline"}
            className="h-auto min-w-0 flex-1 flex-col gap-0 px-1 py-2"
            aria-pressed={d.key === date}
            onClick={() => setDate(d.key)}
          >
            {d.label}
            <span className="text-xs font-normal opacity-80">{dayText(d.key)}</span>
          </Button>
        ))}
      </div>
      <div className="grid gap-2">
        <Label htmlFor="copy-date">{t("date")}</Label>
        <Input id="copy-date" type="date" required value={date} onChange={(e) => setDate(e.target.value)} />
      </div>
      <div className="grid gap-2">
        <Label htmlFor="copy-meal">{t("meal")}</Label>
        <NativeSelect id="copy-meal" value={mealId} onChange={(e) => setMealId(e.target.value)}>
          {data.meals.map((m) => (
            <option key={m.id} value={m.id}>
              {mealName(m)}
            </option>
          ))}
        </NativeSelect>
      </div>
      {stock.length > 0 && (
        <StockChoice label={ts("use")} checked={fromStock} onChange={setFromStock}>
          {stock.map(({ itemId, foodId, grams, short }) => (
            <span key={itemId} className="block">
              {ts(short ? "lineShort" : "line", { food: foods.get(foodId)?.name ?? "", grams: Math.round(grams) })}
            </span>
          ))}
        </StockChoice>
      )}
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose}>
          {copied ? td("close") : td("cancel")}
        </Button>
        <Button type="submit" disabled={!date || samePlace}>
          {t("submit")}
        </Button>
      </DialogFooter>
    </form>
  );
}

type StockLine = { itemId: string; foodId: string; grams: number; short: boolean };

/** One line per food in the stock, even when several entries need it. */
function stockLines(plans: StockPlan[][]): StockLine[] {
  const lines = new Map<string, StockLine>();
  for (const { item, grams } of plans.flat()) {
    const line = lines.get(item.id) ?? { itemId: item.id, foodId: item.foodId, grams: 0, short: false };
    lines.set(item.id, {
      ...line,
      grams: line.grams + Math.min(grams, item.gramsLeft),
      short: line.short || grams > item.gramsLeft,
    });
  }
  return [...lines.values()];
}
