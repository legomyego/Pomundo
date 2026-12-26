"use client";

import { useState } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { useMacroLine } from "@/components/diary/macro-line";
import { MealSelect } from "@/components/diary/meal-select";
import { AppDialog } from "@/components/layout/app-dialog";
import { Notice } from "@/components/layout/notice";
import { useMissingLine } from "@/components/suggest/amounts";
import { useDayContext } from "@/components/suggest/use-day-context";
import { Button } from "@/components/ui/button";
import { DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { formatInput, parseNumber } from "@/lib/numbers";
import { DEFAULT_TARGETS, sumMacros } from "@/lib/nutrition";
import type { AppData } from "@/lib/store/data";
import { mealsToCome, mergeMissing } from "@/lib/suggest/day";
import { missingFor } from "@/lib/suggest/sources";
import { offerActions, takersOf, withOffer, type OwnOffer } from "@/lib/talk/accept";
import { isPossible, scaleItem } from "@/lib/talk/offer";
import { useToday } from "@/lib/use-today";

type Props = {
  target: "diary" | "plan";
  /** The message with the offer. */
  message: string;
  own: OwnOffer;
  author: string;
  data: AppData;
  onClose: () => void;
};

/** How much of an offer, where to, and what it does to the day. Nothing is written before the button. */
export function AcceptDialog({ target, message, own, author, data, onClose }: Props) {
  const t = useTranslations("talk");
  const td = useTranslations("diary");
  const tr = useTranslations("restDay");
  const format = useFormatter();
  const line = useMacroLine();
  const missingLine = useMissingLine(own.foods);
  const today = useToday();
  const { offer } = own;
  const [date, setDate] = useState(today);
  const [mealId, setMealId] = useState(
    () => (mealsToCome(data.meals, data.entries, data.planned, today)[0] ?? data.meals.at(-1))?.id ?? "",
  );
  /** Portions, and the weight where it is one product or dish: changing one changes the other. */
  const whole = offer.items.length === 1 ? offer.items[0].grams : null;
  const [factor, setFactor] = useState({ portions: "1", grams: formatInput(whole) });
  /** Takes the products off the shopping list again. */
  const [undoShopping, setUndoShopping] = useState<(() => void) | null>(null);
  const context = useDayContext(withOffer(data, own), own.foods, date || today);

  const portions = whole ? (parseNumber(factor.grams) ?? 0) / whole : (parseNumber(factor.portions) ?? 0);
  const isDay = target === "diary" ? date !== "" && date <= today : date >= today;
  const amountOk = isPossible(offer.items, portions);
  const valid = amountOk && isDay && mealId !== "";
  const items = own.items.map((item) => ({ ...item, ...scaleItem(item, amountOk ? portions : 0) }));
  const macros = sumMacros(items);
  const missing = valid ? mergeMissing(missingFor(context, takersOf(items)).flat()) : [];

  const kcal = (v: number) => format.number(v, { maximumFractionDigits: 0 });
  const goal = (data.profile.targets ?? DEFAULT_TARGETS).kcal;
  const others = [
    ...data.entries.filter((e) => e.date === date),
    ...(target === "plan" ? data.planned.filter((p) => p.date === date && !p.eaten) : []),
  ];
  const left = Math.round(goal - sumMacros(others).kcal - macros.kcal);

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!valid) return;
    const place = { date, mealId };
    if (target === "diary") offerActions.toDiary(message, own, items, place);
    else offerActions.toPlan(message, own, items, place, td("quickEntry"));
    onClose();
  }

  return (
    <AppDialog
      open
      onClose={onClose}
      title={t(target === "diary" ? "diaryTitle" : "planTitle", { name: offer.name })}
      hint={t("offeredBy", { name: author })}
      noFocus
    >
      <form className="grid min-w-0 gap-4 text-sm" onSubmit={handleSubmit}>
        <div className="grid grid-cols-2 items-end gap-3">
          {offer.kind !== "food" && (
            <div className="grid min-w-0 gap-2">
              <Label htmlFor="accept-portions">{t("portions")}</Label>
              <Input
                id="accept-portions"
                inputMode="decimal"
                autoComplete="off"
                value={factor.portions}
                aria-invalid={!amountOk || undefined}
                onChange={(e) => {
                  const n = parseNumber(e.target.value);
                  setFactor({ portions: e.target.value, grams: whole && n ? formatInput(whole * n) : "" });
                }}
              />
            </div>
          )}
          {whole !== null && (
            <div className="grid min-w-0 gap-2">
              <Label htmlFor="accept-grams">{t("weight")}</Label>
              <Input
                id="accept-grams"
                inputMode="decimal"
                autoComplete="off"
                value={factor.grams}
                aria-invalid={!amountOk || undefined}
                onChange={(e) => {
                  const n = parseNumber(e.target.value);
                  setFactor({ grams: e.target.value, portions: n ? formatInput(n / whole) : "" });
                }}
              />
            </div>
          )}
        </div>
        <div className="grid grid-cols-2 items-end gap-3">
          <div className="grid min-w-0 gap-2">
            <Label htmlFor="accept-day">{tr("day")}</Label>
            <Input
              id="accept-day"
              type="date"
              required
              {...(target === "diary" ? { max: today } : { min: today })}
              value={date}
              onChange={(e) => setDate(e.target.value)}
            />
          </div>
          <div className="grid min-w-0 gap-2">
            <Label htmlFor="accept-meal">{tr("meal")}</Label>
            <MealSelect id="accept-meal" value={mealId} meals={data.meals} onChange={setMealId} />
          </div>
        </div>
        {valid && (
          <div className="grid gap-1 tabular-nums" aria-live="polite">
            <p className="font-medium">{line(macros)}</p>
            <p className="text-muted-foreground">
              {left >= 0 ? t("left", { left: kcal(left), target: kcal(goal) }) : t("over", { over: kcal(-left) })}
            </p>
          </div>
        )}
        {undoShopping ? (
          <Notice
            action={
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  undoShopping();
                  setUndoShopping(null);
                }}
              >
                {t("undo")}
              </Button>
            }
          >
            {t("inShopping")}
          </Notice>
        ) : (
          missing.length > 0 && (
            <div className="grid justify-items-start gap-2">
              <p className="break-words">
                {t(target === "diary" ? "notAtHome" : "willBeBought", { foods: missingLine(missing) })}
              </p>
              {target === "diary" && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    const undo = offerActions.toShopping(own, missing);
                    setUndoShopping(() => undo);
                  }}
                >
                  {t("toShopping")}
                </Button>
              )}
            </div>
          )
        )}
        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose}>
            {td("cancel")}
          </Button>
          <Button type="submit" disabled={!valid}>
            {t(target === "diary" ? "write" : "plan")}
          </Button>
        </DialogFooter>
      </form>
    </AppDialog>
  );
}
