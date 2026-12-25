"use client";

import { useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { House, ShoppingCart } from "lucide-react";
import { useMacroLine } from "@/components/diary/macro-line";
import { useMissingLine, usePartAmount } from "@/components/suggest/amounts";
import { DayDraft } from "@/components/suggest/day-draft";
import { useDayContext } from "@/components/suggest/use-day-context";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/select";
import type { MealSlot } from "@/lib/diary/types";
import type { FoodIndex } from "@/lib/foods/all-foods";
import type { Macros } from "@/lib/nutrition";
import type { AppData } from "@/lib/store/data";
import { leftForDay, mealsToCome, mergeMissing, partId, suggestDay, type DraftMeal } from "@/lib/suggest/day";
import { PARTS, RULES, useMealShape, type MealShape, type Part, type Rule } from "@/lib/suggest/shape";
import { useSuggestChoices } from "@/lib/suggest/skip";
import { selectable } from "@/lib/suggest/sources";

const MIN_KCAL = 50; // Less than this is not worth a meal.

type Props = {
  open: boolean;
  onClose: () => void;
  data: AppData;
  foods: FoodIndex;
  date: string;
  target: Macros;
  mealName: (meal: MealSlot) => string;
  /** The day is in the plan; so many products are missing for it. */
  onPlanned: (toBuy: number) => void;
};

/** All the meals that are left for the day at once, from the stock and from what can be bought. */
export function DayDialog({ open, onClose, ...props }: Props) {
  const t = useTranslations("restDay");
  const td = useTranslations("diary");
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        closeLabel={td("close")}
        placement="top"
        onOpenAutoFocus={(e) => e.preventDefault()}
      >
        <DialogHeader>
          <DialogTitle className="pr-6 leading-tight">{t("title")}</DialogTitle>
          <DialogDescription>{t("hint")}</DialogDescription>
        </DialogHeader>
        <Planner onClose={onClose} {...props} />
      </DialogContent>
    </Dialog>
  );
}

function Planner({ onClose, data, foods, date, target, mealName, onPlanned }: Omit<Props, "open">) {
  const t = useTranslations("restDay");
  const tf = useTranslations("food");
  const line = useMacroLine();
  const amount = usePartAmount();
  const missingLine = useMissingLine(foods);
  const [choices, choose] = useSuggestChoices();
  const [shape, setRule] = useMealShape();
  const context = useDayContext(data, foods, date, choices, shape);
  const [mealIds, setMealIds] = useState(() =>
    mealsToCome(data.meals, data.entries, data.planned, date).map((m) => m.id),
  );
  /** null = the options. */
  const [draft, setDraft] = useState<DraftMeal[] | null>(null);

  const left = useMemo(() => leftForDay(target, data.entries, data.planned, date), [target, data, date]);
  const slots = useMemo(() => data.meals.filter((m) => mealIds.includes(m.id)), [data.meals, mealIds]);
  const enough = left.kcal >= MIN_KCAL;
  const days = useMemo(() => (enough ? suggestDay(context, slots, left) : []), [enough, context, slots, left]);
  const nameOf = (id: string) => mealName(data.meals.find((m) => m.id === id) ?? { key: null, name: null } as MealSlot);

  if (draft) {
    return (
      <DayDraft
        context={context}
        meals={draft}
        left={left}
        mealName={nameOf}
        onChange={setDraft}
        onBack={() => setDraft(null)}
        onPlanned={(missing) => {
          onPlanned(mergeMissing(missing).length);
          onClose();
        }}
        onEaten={onClose}
      />
    );
  }

  return (
    <div className="grid min-w-0 gap-4">
      <p className="text-sm tabular-nums">
        {enough ? (
          <>
            {t("left")}: {line(left)}
          </>
        ) : (
          t("nothingLeft")
        )}
      </p>

      <div role="group" aria-label={t("meals")} className="grid gap-2">
        <span className="text-sm leading-none font-medium">{t("meals")}</span>
        <div className="flex flex-wrap gap-2">
          {data.meals.map((m) => {
            const on = mealIds.includes(m.id);
            return (
              <Button
                key={m.id}
                size="sm"
                variant={on ? "default" : "outline"}
                aria-pressed={on}
                className="max-w-full"
                onClick={() => setMealIds((ids) => (on ? ids.filter((id) => id !== m.id) : [...ids, m.id]))}
              >
                <span className="truncate">{mealName(m)}</span>
              </Button>
            );
          })}
        </div>
      </div>

      {slots.length === 0 && <p className="text-sm">{t("noMeals")}</p>}
      {enough && slots.length > 0 && days.length === 0 && <p className="text-sm">{t("noOptions")}</p>}
      {days.length > 0 && !days[0].fits && <p className="text-muted-foreground text-sm">{t("onlyNear")}</p>}

      <ul className="grid gap-3">
        {days.map((day) => (
          <li key={day.key} className="bg-card grid gap-3 rounded-2xl border p-3">
            <p className="flex items-start gap-2 text-sm">
              {day.missing.length === 0 ? (
                <>
                  <House className="text-primary mt-0.5 size-4 shrink-0" />
                  <span className="text-primary font-medium">{t("allHome")}</span>
                </>
              ) : (
                <>
                  <ShoppingCart className="text-muted-foreground mt-0.5 size-4 shrink-0" />
                  <span className="min-w-0 break-words">{t("toBuy", { foods: missingLine(day.missing) })}</span>
                </>
              )}
            </p>
            {day.meals.map((meal) => (
              <section key={meal.mealId} className="text-sm">
                <h3 className="font-semibold break-words">{nameOf(meal.mealId)}</h3>
                <ul>
                  {meal.parts.map((part) => (
                    <li key={partId(part)} className="flex justify-between gap-3">
                      <span className="min-w-0 break-words">
                        {(part.recipe ?? part.food)!.name}
                        {part.food?.state && (
                          <span className="text-muted-foreground"> · {tf(`stateWeight.${part.food.state}`)}</span>
                        )}
                      </span>
                      <span className="text-muted-foreground shrink-0 tabular-nums">{amount(part)}</span>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
            <div className="flex items-center justify-between gap-3">
              <span className="text-muted-foreground text-xs tabular-nums">{line(day.total)}</span>
              <Button size="sm" onClick={() => setDraft(day.meals)}>
                {t("pick")}
              </Button>
            </div>
          </li>
        ))}
      </ul>

      {slots.length > 0 && (
        <Button
          variant="outline"
          className="w-full"
          onClick={() => setDraft(slots.map((m) => ({ mealId: m.id, parts: [] })))}
        >
          {t("own")}
        </Button>
      )}

      <Shape shape={shape} onRule={setRule} />
      <Choices list={selectable(context)} onChoose={choose} />
    </div>
  );
}

/** What lunch and dinner are made of. */
function Shape({ shape, onRule }: { shape: MealShape; onRule: (part: Part, rule: Rule) => void }) {
  const t = useTranslations("restDay");
  return (
    <details>
      <summary className="cursor-pointer text-sm font-medium">{t("shape")}</summary>
      <p className="text-muted-foreground mt-2 text-xs">{t("shapeHint")}</p>
      <div className="mt-3 grid grid-cols-2 gap-3">
        {PARTS.map((part) => (
          <div key={part} className="grid min-w-0 content-end gap-2">
            <Label htmlFor={`shape-${part}`}>{t(`parts.${part}`)}</Label>
            <NativeSelect
              id={`shape-${part}`}
              value={shape[part]}
              onChange={(e) => onRule(part, e.target.value as Rule)}
            >
              {RULES.map((rule) => (
                <option key={rule} value={rule}>
                  {t(`rules.${rule}`)}
                </option>
              ))}
            </NativeSelect>
          </div>
        ))}
      </div>
    </details>
  );
}

type ChoicesProps = { list: ReturnType<typeof selectable>; onChoose: (foodId: string, use: boolean) => void };

/** Foods to switch on and off. */
function Choices({ list, onChoose }: ChoicesProps) {
  const t = useTranslations("restDay");
  if (list.length === 0) return null;
  return (
    <details>
      <summary className="cursor-pointer text-sm font-medium">{t("choose")}</summary>
      {[true, false].map((home) => {
        const foods = list.filter((f) => f.home === home);
        if (foods.length === 0) return null;
        return (
          <section key={String(home)} className="mt-3 grid gap-2">
            <h3 className="text-muted-foreground text-xs font-medium">{t(home ? "atHome" : "usual")}</h3>
            <div className="flex flex-wrap gap-2">
              {foods.map(({ food, on }) => (
                <Button
                  key={food.id}
                  size="sm"
                  variant={on ? "default" : "outline"}
                  aria-pressed={on}
                  className="h-auto min-h-9 min-w-0 shrink text-left whitespace-normal"
                  onClick={() => onChoose(food.id, !on)}
                >
                  {food.name}
                </Button>
              ))}
            </div>
          </section>
        );
      })}
    </details>
  );
}
