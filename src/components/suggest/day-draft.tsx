"use client";

import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { Check, Pencil, Plus, Replace, Shuffle, Trash2, X } from "lucide-react";
import { useMacroLine } from "@/components/diary/macro-line";
import { useHomeStock } from "@/components/pantry/home-stock";
import { AmountStep, type AmountContext, type QuickAmount } from "@/components/scanner/amount-step";
import { FoodDialog } from "@/components/search/search-dialog";
import { useMissingLine, usePartAmount } from "@/components/suggest/amounts";
import { Button } from "@/components/ui/button";
import { DialogFooter } from "@/components/ui/dialog";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { RowMenu } from "@/components/ui/row-menu";
import { addDish } from "@/lib/diary/add-dish";
import type { Macros } from "@/lib/nutrition";
import { parseNumber } from "@/lib/numbers";
import type { Food } from "@/lib/foods/types";
import { plannerActions } from "@/lib/planner/actions";
import type { Missing } from "@/lib/planner/needs";
import { recipeFacts } from "@/lib/recipes/calc";
import {
  dayMissing,
  dayTotal,
  draftPart,
  mealTotal,
  mergeMissing,
  otherMeals,
  partId,
  settle,
  toPlan,
  type DraftMeal,
  type DraftPart,
} from "@/lib/suggest/day";
import type { DayContext } from "@/lib/suggest/sources";

const MAX_GRAMS = 10_000;

type Props = {
  context: DayContext;
  meals: DraftMeal[];
  /** Calories the day still has. */
  left: Macros;
  mealName: (mealId: string) => string;
  onChange: (meals: DraftMeal[]) => void;
  onBack: () => void;
  onPlanned: (missing: Missing[]) => void;
  onEaten: () => void;
};

/** index = the part to replace, null = one more. */
type Picking = { mealId: string; index: number | null };

/** The chosen day: everything in it can be replaced, and the grams follow. */
export function DayDraft({ context, meals, left, mealName, onChange, onBack, onPlanned, onEaten }: Props) {
  const t = useTranslations("restDay");
  const td = useTranslations("diary");
  const tr = useTranslations("recipes");
  const line = useMacroLine();
  const missingLine = useMissingLine(context.foods);
  const [picking, setPicking] = useState<Picking | null>(null);
  /** Meal the last "another option" found nothing for. */
  const [noOther, setNoOther] = useState<string | null>(null);

  // It takes the place of the options, which may have been scrolled down.
  const top = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // Braces matter: newer browsers return a promise here, and React would take it for a cleanup.
    top.current?.closest("[role=dialog]")?.scrollTo(0, 0);
  }, []);

  const missing = dayMissing(context, meals);
  const toBuy = mergeMissing(missing.flat(2));
  const isEmpty = meals.every((m) => m.parts.length === 0);

  /** `fit` = the other grams follow. */
  function setParts(mealId: string, parts: DraftPart[], fit = true) {
    const next = meals.map((m) => (m.mealId === mealId ? { ...m, parts } : m));
    setNoOther(null);
    onChange(fit ? settle(context, next, mealId, left) : next);
  }

  function pick(part: DraftPart) {
    if (!picking) return;
    const parts = meals.find((m) => m.mealId === picking.mealId)!.parts;
    // The same food twice in a meal would be two lines for one thing.
    const others = parts.map((p, i) => (i !== picking.index && partId(p) === partId(part) ? null : p));
    const next = picking.index === null ? [...others, part] : others.map((p, i) => (i === picking.index ? part : p));
    setParts(picking.mealId, next.filter((p) => p !== null));
    setPicking(null);
  }

  /** Goes through the options one by one: the plate shown last goes to the end of the line. */
  const [seen, setSeen] = useState<Record<string, string[]>>({});
  function another(meal: DraftMeal) {
    const key = (parts: DraftPart[]) => parts.map(partId).join("|");
    const found = otherMeals(context, meals, meal.mealId, left);
    if (found.length === 0) {
      setNoOther(meal.mealId);
      return;
    }
    const shown = [...(seen[meal.mealId] ?? []), key(meal.parts)];
    const fresh = found.find((p) => !shown.includes(key(p)));
    setSeen({ ...seen, [meal.mealId]: fresh ? shown : [key(meal.parts)] });
    setParts(meal.mealId, fresh ?? found[0], false);
  }

  const picked = picking && meals.find((m) => m.mealId === picking.mealId);
  const replaced = picked && picking.index !== null ? picked.parts[picking.index] : null;

  return (
    <div ref={top} className="grid min-w-0 gap-4">
      {meals.map((meal, m) => (
        <section key={meal.mealId} className="bg-card grid min-w-0 gap-1 rounded-2xl border p-3">
          <div className="flex items-baseline justify-between gap-3">
            <h3 className="min-w-0 font-semibold break-words">{mealName(meal.mealId)}</h3>
            {meal.parts.length > 0 && (
              <span className="text-muted-foreground shrink-0 text-xs tabular-nums">
                {Math.round(mealTotal(meal).kcal)} {td("kcal")}
              </span>
            )}
          </div>
          {meal.parts.length === 0 ? (
            <p className="text-muted-foreground py-1 text-sm">{t("emptyMeal")}</p>
          ) : (
            <ul className="divide-y">
              {meal.parts.map((part, i) => (
                <PartRow
                  key={partId(part)}
                  part={part}
                  missing={missing[m][i]}
                  missingLine={missingLine}
                  onGrams={(grams) =>
                    setParts(
                      meal.mealId,
                      meal.parts.map((p, j) => (j === i ? draftPart(sourceOf(p), grams, context.foods) : p)),
                    )
                  }
                  onReplace={() => setPicking({ mealId: meal.mealId, index: i })}
                  onRemove={() => setParts(meal.mealId, meal.parts.filter((_, j) => j !== i))}
                />
              ))}
            </ul>
          )}
          {noOther === meal.mealId && (
            <p className="text-sm" role="status">
              {t("noOther")}
            </p>
          )}
          <div className="mt-1 flex flex-wrap gap-2">
            <Button variant="outline" size="sm" onClick={() => setPicking({ mealId: meal.mealId, index: null })}>
              <Plus />
              {t("add")}
            </Button>
            <Button variant="outline" size="sm" onClick={() => another(meal)}>
              <Shuffle />
              {t("another")}
            </Button>
          </div>
        </section>
      ))}

      <div className="grid gap-1 text-sm">
        <p className="flex justify-between gap-3 font-medium">
          <span>{t("total")}</span>
          <span className="tabular-nums">
            {t("of", { total: Math.round(dayTotal(meals).kcal), left: Math.round(Math.max(left.kcal, 0)) })}{" "}
            {td("kcal")}
          </span>
        </p>
        <p className="text-muted-foreground text-xs tabular-nums">{line(dayTotal(meals))}</p>
        {!isEmpty && (
          <p className="break-words">{toBuy.length > 0 ? t("toBuy", { foods: missingLine(toBuy) }) : t("allHome")}</p>
        )}
      </div>

      <DialogFooter>
        <Button variant="outline" onClick={onBack}>
          {t("back")}
        </Button>
        <Button
          variant="outline"
          disabled={isEmpty}
          onClick={() => {
            for (const { mealId, parts } of meals) {
              for (const { food, recipe, grams, macros } of parts) {
                const name = (recipe ?? food)!.name;
                addDish({ date: context.date, mealId, name, food, recipe, grams, macros }, context.foods);
              }
            }
            onEaten();
          }}
        >
          {t("toDiary")}
        </Button>
        <Button
          disabled={isEmpty}
          onClick={() => {
            plannerActions.add(...toPlan(meals, context.date));
            onPlanned(toBuy);
          }}
        >
          {t(toBuy.length > 0 ? "toPlanAndShop" : "toPlan")}
        </Button>
      </DialogFooter>

      <FoodDialog
        start={picking ? "search" : null}
        onClose={() => setPicking(null)}
        title={
          replaced
            ? t("replaceTitle", { name: (replaced.recipe ?? replaced.food)!.name })
            : t("addTitle", { meal: picking ? mealName(picking.mealId) : "" })
        }
        withCooked
        amount={(rest) => (
          <PartFoodAmount {...rest} onSave={(food, grams) => pick(draftPart({ food }, grams, context.foods))} />
        )}
        recipeAmount={({ recipe, ...rest }) => {
          const { per100, servingGrams } = recipeFacts(recipe, context.foods);
          return (
            <AmountStep
              {...rest}
              food={{ name: recipe.name, ...per100 }}
              submitLabel={t("use")}
              quick={[1, 0.5, 2].map(
                (n): QuickAmount => ({
                  label: tr("servingsQuick", { n, grams: Math.round(servingGrams * n) }),
                  grams: servingGrams * n,
                }),
              )}
              onSave={(grams) => pick(draftPart({ recipe }, grams, context.foods))}
              extra={() => <FitButton onClick={() => pick(draftPart({ recipe }, null, context.foods))} />}
            />
          );
        }}
      />
    </div>
  );
}

function FitButton({ onClick }: { onClick: () => void }) {
  const t = useTranslations("restDay");
  return (
    <Button type="button" variant="outline" className="h-auto min-h-10 whitespace-normal" onClick={onClick}>
      {t("fit")}
    </Button>
  );
}

/** grams = null: the app chooses them. */
function PartFoodAmount({
  resolve,
  onSave,
  ...context
}: AmountContext & { onSave: (food: Food, grams: number | null) => void }) {
  const t = useTranslations("restDay");
  const home = useHomeStock(context.food, "whole");
  function save(grams: number | null) {
    if (!home.isReady(grams)) return;
    const food = resolve();
    home.save(food, grams);
    onSave(food, grams);
  }
  return (
    <AmountStep
      {...context}
      submitLabel={t("use")}
      onSave={save}
      extra={(grams) => (
        <>
          <FitButton onClick={() => save(null)} />
          {home.question(grams)}
        </>
      )}
    />
  );
}

const sourceOf = ({ food, recipe }: DraftPart) => (recipe ? { recipe } : { food: food! });

type RowProps = {
  part: DraftPart;
  missing: Missing[];
  missingLine: (missing: Missing[]) => string;
  onGrams: (grams: number) => void;
  onReplace: () => void;
  onRemove: () => void;
};

function PartRow({ part, missing, missingLine, onGrams, onReplace, onRemove }: RowProps) {
  const t = useTranslations("restDay");
  const td = useTranslations("diary");
  const tf = useTranslations("food");
  const amount = usePartAmount();
  /** null = the grams are not being changed. */
  const [typed, setTyped] = useState<string | null>(null);
  const name = (part.recipe ?? part.food)!.name;

  if (typed !== null) {
    const grams = parseNumber(typed);
    const valid = grams !== null && grams > 0 && grams <= MAX_GRAMS;
    return (
      <li>
        <form
          className="grid gap-1 py-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (!valid) return;
            onGrams(grams);
            setTyped(null);
          }}
        >
          <span className="text-sm break-words">{name}</span>
          <span className="flex items-center gap-1">
            <Input
              autoFocus
              inputMode="decimal"
              autoComplete="off"
              aria-label={t("gramsOf", { name })}
              aria-invalid={!valid || undefined}
              value={typed}
              onFocus={(e) => e.currentTarget.select()}
              onChange={(e) => setTyped(e.target.value)}
            />
            <Button type="submit" variant="ghost" size="icon" aria-label={t("saveGrams")}>
              <Check />
            </Button>
            <Button type="button" variant="ghost" size="icon" aria-label={td("cancel")} onClick={() => setTyped(null)}>
              <X />
            </Button>
          </span>
        </form>
      </li>
    );
  }

  return (
    <li>
      <RowMenu
        items={
          <>
            <DropdownMenuItem onSelect={() => setTyped(String(Math.round(part.grams)))}>
              <Pencil />
              {t("grams")}
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={onReplace}>
              <Replace />
              {t("replace")}
            </DropdownMenuItem>
            <DropdownMenuItem variant="destructive" onSelect={onRemove}>
              <Trash2 />
              {t("remove")}
            </DropdownMenuItem>
          </>
        }
      >
        <span className="min-w-0 flex-1">
          <span className="line-clamp-2 break-words">{name}</span>
          {(part.food?.state || missing.length > 0) && (
            <span className="text-muted-foreground block text-xs tabular-nums">
              {[
                part.food?.state && tf(`stateWeight.${part.food.state}`),
                missing.length > 0 &&
                  (part.recipe
                    ? t("buyFoods", { foods: missingLine(missing) })
                    : t("buyMore", { grams: Math.ceil(missing[0].grams) })),
              ]
                .filter(Boolean)
                .join(" · ")}
            </span>
          )}
        </span>
        <span className="shrink-0 text-right tabular-nums">
          <span className="block">{amount(part)}</span>
          <span className="text-muted-foreground block text-xs">
            {Math.round(part.macros.kcal)} {td("kcal")}
          </span>
        </span>
      </RowMenu>
    </li>
  );
}
