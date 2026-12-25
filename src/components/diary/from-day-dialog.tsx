"use client";

import { useMemo, useState } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { addDays, fromDateKey } from "@/lib/dates";
import { totalsByDay } from "@/lib/diary/days";
import type { DiaryEntry, MealSlot } from "@/lib/diary/types";
import { sumMacros } from "@/lib/nutrition";

/** Days shown at first and with each "show more". */
const DAYS = 14;

type ListProps = {
  entries: DiaryEntry[];
  meals: MealSlot[];
  /** The day that is being filled: its own food is not offered. */
  date: string;
  today: string;
  mealName: (meal: MealSlot) => string;
  onAdd: (entries: DiaryEntry[], name: string) => void;
};

type Props = ListProps & {
  /** The meal that is being filled. null = closed. */
  meal: MealSlot | null;
  onClose: () => void;
};

/** Food of the days before: a dish or a whole meal is added with one tap. */
export function FromDayDialog({ meal, onClose, ...list }: Props) {
  const t = useTranslations("fromDay");
  const td = useTranslations("diary");
  return (
    <Dialog open={meal !== null} onOpenChange={(o) => !o && onClose()}>
      <DialogContent closeLabel={td("close")} placement="top" onOpenAutoFocus={(e) => e.preventDefault()}>
        <DialogHeader>
          <DialogTitle className="pr-6 leading-tight">
            {meal && t("title", { meal: list.mealName(meal) })}
          </DialogTitle>
          <DialogDescription>{t("hint")}</DialogDescription>
        </DialogHeader>
        {meal && <DayList {...list} />}
      </DialogContent>
    </Dialog>
  );
}

const plain = (text: string) => text.toLowerCase().replaceAll("ё", "е");

function DayList({ entries, meals, date, today, mealName, onAdd }: ListProps) {
  const t = useTranslations("fromDay");
  const td = useTranslations("diary");
  const tc = useTranslations("copy");
  const format = useFormatter();
  const [query, setQuery] = useState("");
  const [limit, setLimit] = useState(DAYS);
  const wanted = plain(query.trim());

  const days = useMemo(() => {
    const found = entries.filter(
      (e) => e.date <= today && e.date !== date && (!wanted || plain(e.note ?? "").includes(wanted)),
    );
    return [...totalsByDay(found).values()].sort((a, b) => b.date.localeCompare(a.date));
  }, [entries, date, today, wanted]);

  const n = (v: number) => format.number(v, { maximumFractionDigits: 0 });
  const kcal = (list: DiaryEntry[]) => `${n(sumMacros(list).kcal)}\u00a0${td("kcal")}`;
  const dayName = (day: string) => {
    const text = format.dateTime(fromDateKey(day), { weekday: "short", day: "numeric", month: "long" });
    if (day === today) return `${td("today")}, ${text}`;
    return day === addDays(today, -1) ? `${tc("yesterday")}, ${text}` : text;
  };

  return (
    <div className="grid min-w-0 gap-4">
      <Input
        type="search"
        aria-label={t("search")}
        placeholder={t("search")}
        autoComplete="off"
        value={query}
        onChange={(e) => {
          setQuery(e.target.value);
          setLimit(DAYS);
        }}
      />
      {days.length === 0 && <p className="text-muted-foreground text-sm">{t(wanted ? "notFound" : "empty")}</p>}
      {days.slice(0, limit).map((day) => (
        <section key={day.date} className="min-w-0 space-y-2">
          <h3 className="border-b pb-1 font-semibold">{dayName(day.date)}</h3>
          {meals.map((meal) => {
            const list = day.entries.filter((e) => e.mealId === meal.id);
            if (list.length === 0) return null;
            return (
              <div key={meal.id}>
                <div className="flex min-h-8 items-center gap-2">
                  <p className="text-muted-foreground min-w-0 flex-1 truncate text-sm">{mealName(meal)}</p>
                  {/* While searching, the list is only a part of the meal. */}
                  {list.length > 1 && !wanted && (
                    <Button
                      variant="outline"
                      size="sm"
                      aria-label={t("addAllOf", { meal: mealName(meal), day: dayName(day.date) })}
                      onClick={() => onAdd(list, `${mealName(meal)}, ${dayName(day.date)}`)}
                    >
                      {t("addAll")}, {kcal(list)}
                    </Button>
                  )}
                </div>
                <ul>
                  {list.map((e) => (
                    <li key={e.id}>
                      <button
                        type="button"
                        className="hover:bg-accent focus-visible:ring-ring/50 -mx-2 flex w-[calc(100%+1rem)] items-center gap-3 rounded-lg px-2 py-2 text-left text-sm outline-none focus-visible:ring-[3px]"
                        onClick={() => onAdd([e], e.note ?? td("quickEntry"))}
                      >
                        <span className="min-w-0 flex-1">
                          <span className="line-clamp-2 break-words">{e.note ?? td("quickEntry")}</span>
                          <span className="text-muted-foreground block text-xs tabular-nums">
                            {e.grams !== undefined && `${n(e.grams)}\u00a0${td("grams")} · `}
                            {kcal([e])}
                          </span>
                        </span>
                        <Plus className="text-primary size-5 shrink-0" aria-hidden />
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            );
          })}
        </section>
      ))}
      {days.length > limit && (
        <Button variant="outline" onClick={() => setLimit(limit + DAYS)}>
          {t("more")}
        </Button>
      )}
    </div>
  );
}
