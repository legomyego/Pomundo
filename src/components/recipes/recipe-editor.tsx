"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { ChevronLeft, Plus, Trash2 } from "lucide-react";
import { useMacroLine } from "@/components/diary/macro-line";
import { useHomeStock } from "@/components/pantry/home-stock";
import { AmountStep, type AmountContext } from "@/components/scanner/amount-step";
import { FoodDialog, type FoodDialogStart } from "@/components/search/search-dialog";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useDraft } from "@/lib/drafts";
import type { FoodIndex } from "@/lib/foods/all-foods";
import { parseNumber } from "@/lib/numbers";
import { macrosForGrams } from "@/lib/nutrition";
import { recipeActions } from "@/lib/recipes/actions";
import { recipeFacts } from "@/lib/recipes/calc";
import type { Recipe, RecipeInput } from "@/lib/recipes/types";
import { resolveId } from "@/lib/store/store";

const MAX_SERVINGS = 100;
const MAX_GRAMS = 100_000;
const show = (v: number | null) => (v === null ? "" : String(v).replace(".", ","));

type Line = { key: number; foodId: string; grams: string };

/** The recipe as it is typed. */
export type RecipeFields = { name: string; servings: string; totalGrams: string; notes: string; lines: Line[] };

const toFields = (recipe: RecipeInput | null): RecipeFields => ({
  name: recipe?.name ?? "",
  servings: show(recipe?.servings ?? 1),
  totalGrams: show(recipe?.totalGrams ?? null),
  notes: recipe?.notes ?? "",
  lines: recipe?.items.map((i, key) => ({ key, foodId: i.foodId, grams: show(i.grams) })) ?? [],
});

type Props = {
  /** Where the unsaved recipe is kept. */
  draftKey: string;
  recipe: Recipe | null;
  /** What a new recipe starts with, when it was read from a page. */
  start?: RecipeInput | null;
  foods: FoodIndex;
  /** Also called with unsaved changes: they stay in the draft. */
  onClose: () => void;
  /** Called instead of onClose when the recipe was saved. */
  onSaved?: (recipe: Recipe) => void;
  /** `start` can be made again at any time, so it is not kept or asked about until something is changed. */
  disposable?: boolean;
  /** Where the arrow leads, when it is not the list of recipes. */
  backLabel?: string;
  /** What else happens on saving, shown above the buttons. */
  children?: React.ReactNode;
};

export function RecipeEditor({
  draftKey,
  recipe,
  start = null,
  foods,
  onClose,
  onSaved,
  disposable = false,
  backLabel,
  children,
}: Props) {
  const t = useTranslations("recipes");
  const tf = useTranslations("food");
  const td = useTranslations("drafts");
  const line = useMacroLine();
  const draft = useDraft(draftKey, toFields(recipe), toFields(recipe ?? start));
  const { name, servings, totalGrams, notes, lines } = draft.value;
  const edit = (patch: Partial<RecipeFields>) => draft.set((fields) => ({ ...fields, ...patch }));
  const setLines = (change: (lines: Line[]) => Line[]) =>
    draft.set((fields) => ({ ...fields, lines: change(fields.lines) }));
  const [picking, setPicking] = useState<FoodDialogStart | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [discarding, setDiscarding] = useState(false);
  const [invalid, setInvalid] = useState(false);
  const [untouched] = useState(() => JSON.stringify(toFields(recipe ?? start)));
  const worthKeeping = draft.changed && !(disposable && JSON.stringify(draft.value) === untouched);

  const parsedLines = lines.map((l) => ({
    ...l,
    foodId: resolveId(l.foodId),
    value: parseNumber(l.grams) ?? NaN,
  }));
  const items = parsedLines.filter((l) => l.value > 0).map((l) => ({ foodId: l.foodId, grams: l.value }));
  const parsedServings = parseNumber(servings) ?? NaN;
  const parsedTotal = parseNumber(totalGrams);
  const facts = recipeFacts(
    {
      items,
      servings: parsedServings > 0 ? parsedServings : 1,
      totalGrams: parsedTotal && parsedTotal > 0 ? parsedTotal : null,
    },
    foods,
  );

  function leave() {
    if (!worthKeeping) draft.clear();
    onClose();
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const valid =
      name.trim() !== "" &&
      items.length > 0 &&
      parsedLines.every((l) => l.value > 0 && l.value <= MAX_GRAMS) &&
      parsedServings > 0 &&
      parsedServings <= MAX_SERVINGS &&
      (parsedTotal === null || (parsedTotal > 0 && parsedTotal <= MAX_GRAMS));
    if (!valid) {
      setInvalid(true);
      return;
    }
    const saved = recipeActions.save(
      {
        name: name.trim(),
        servings: parsedServings,
        totalGrams: parsedTotal,
        notes: notes.trim() || null,
        items,
      },
      recipe?.id ?? null,
    );
    draft.clear();
    if (onSaved) onSaved(saved);
    else onClose();
  }

  return (
    <>
      <form onSubmit={handleSubmit} className="space-y-4">
        <header className="space-y-1">
          <div className="flex items-center gap-1">
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="-ml-2"
              aria-label={backLabel ?? td("toRecipes")}
              onClick={leave}
            >
              <ChevronLeft />
            </Button>
            <h1 className="min-w-0 flex-1 text-2xl font-semibold">{recipe ? t("edit") : t("new")}</h1>
            {recipe && (
              <Button type="button" variant="ghost" size="sm" onClick={() => setDeleting(true)}>
                <Trash2 />
                {t("delete")}
              </Button>
            )}
          </div>
          <p className="text-muted-foreground text-xs">{td("recipeHint")}</p>
        </header>

        <div className="grid gap-2">
          <Label htmlFor="recipe-name">{t("name")}</Label>
          <Input
            id="recipe-name"
            value={name}
            onChange={(e) => edit({ name: e.target.value })}
            placeholder={t("namePlaceholder")}
            autoComplete="off"
          />
        </div>

        <section className="space-y-2">
          <h2 className="text-sm font-medium">{t("ingredients")}</h2>
          {lines.length === 0 && <p className="text-muted-foreground text-sm">{t("noIngredients")}</p>}
          <ul className="divide-y">
            {parsedLines.map((l) => {
              const food = foods.get(l.foodId);
              const label = food?.name ?? t("unknownFood");
              return (
                <li key={l.key} className="flex items-center gap-2 py-2">
                  <div className="min-w-0 flex-1 text-sm">
                    <p className="break-words">
                      {label}
                      {food?.state && (
                        <span className="text-muted-foreground"> · {tf(`stateWeight.${food.state}`)}</span>
                      )}
                    </p>
                    {food && l.value > 0 && (
                      <p className="text-muted-foreground text-xs tabular-nums">
                        {line(macrosForGrams(food, l.value))}
                      </p>
                    )}
                  </div>
                  <Input
                    inputMode="decimal"
                    autoComplete="off"
                    className="w-20 text-right"
                    aria-label={t("ingredientGrams", { name: label })}
                    aria-invalid={(invalid && !(l.value > 0)) || undefined}
                    value={l.grams}
                    onChange={(e) => {
                      const grams = e.target.value;
                      setLines((all) => all.map((x) => (x.key === l.key ? { ...x, grams } : x)));
                    }}
                  />
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label={t("removeIngredient", { name: label })}
                    onClick={() => setLines((all) => all.filter((x) => x.key !== l.key))}
                  >
                    <Trash2 />
                  </Button>
                </li>
              );
            })}
          </ul>
          <Button type="button" variant="outline" className="w-full" onClick={() => setPicking("search")}>
            <Plus />
            {t("addIngredient")}
          </Button>
        </section>

        <div className="grid grid-cols-2 items-end gap-3">
          <div className="grid gap-2">
            <Label htmlFor="recipe-servings">{t("servings")}</Label>
            <Input
              id="recipe-servings"
              inputMode="decimal"
              autoComplete="off"
              value={servings}
              onChange={(e) => edit({ servings: e.target.value })}
            />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="recipe-total">{t("totalGrams")}</Label>
            <Input
              id="recipe-total"
              inputMode="decimal"
              autoComplete="off"
              value={totalGrams}
              onChange={(e) => edit({ totalGrams: e.target.value })}
            />
          </div>
        </div>
        <p className="text-muted-foreground text-xs">
          {t("totalGramsHint", { grams: Math.round(items.reduce((sum, i) => sum + i.grams, 0)) })}
        </p>

        <div className="grid gap-2">
          <Label htmlFor="recipe-notes">{t("notes")}</Label>
          <textarea
            id="recipe-notes"
            rows={3}
            value={notes}
            onChange={(e) => edit({ notes: e.target.value })}
            className="border-input focus-visible:border-ring focus-visible:ring-ring/50 w-full rounded-md border bg-transparent px-3 py-2 text-base shadow-xs outline-none focus-visible:ring-[3px] md:text-sm"
          />
        </div>

        <Card>
          <CardContent className="space-y-1 text-sm tabular-nums" aria-live="polite">
            <p className="font-medium">
              {t("perServing", { grams: Math.round(facts.servingGrams) })}: {line(facts.perServing)}
            </p>
            <p>
              {t("per100")}: {line(facts.per100)}
            </p>
            <p className="text-muted-foreground">
              {t("whole", { grams: Math.round(facts.grams) })}: {line(facts.total)}
            </p>
            {facts.missing > 0 && <p className="text-destructive">{t("missing", { count: facts.missing })}</p>}
          </CardContent>
        </Card>

        {invalid && (
          <p className="text-destructive text-sm" role="alert">
            {t("invalid")}
          </p>
        )}
        {children}
        <div className="flex gap-2">
          <Button
            type="button"
            variant="outline"
            className="flex-1"
            onClick={() => (worthKeeping ? setDiscarding(true) : leave())}
          >
            {t("cancel")}
          </Button>
          <Button type="submit" className="flex-1">
            {t("save")}
          </Button>
        </div>
      </form>

      {/* Outside the form: submitting a dialog must not submit the recipe. */}
      <FoodDialog
        start={picking}
        onClose={() => setPicking(null)}
        title={t("addTitle")}
        amount={(context) => (
          <IngredientAmount
            {...context}
            onSave={(foodId, grams) => {
              setLines((all) => [
                ...all,
                { key: Math.max(-1, ...all.map((l) => l.key)) + 1, foodId, grams: show(grams) },
              ]);
              setInvalid(false);
              setPicking(null);
            }}
          />
        )}
      />

      <ConfirmDialog
        open={discarding}
        onOpenChange={setDiscarding}
        title={td(recipe ? "discardChanges" : "discardRecipe")}
        text={td("discardText")}
        confirmLabel={td("discard")}
        onConfirm={() => {
          draft.clear();
          onClose();
        }}
      />
      {recipe && (
        <ConfirmDialog
          open={deleting}
          onOpenChange={setDeleting}
          title={t("deleteTitle", { name: recipe.name })}
          text={t("deleteText")}
          confirmLabel={t("delete")}
          onConfirm={() => {
            recipeActions.delete(recipe.id);
            draft.clear();
            onClose();
          }}
        />
      )}
    </>
  );
}

function IngredientAmount({
  resolve,
  onSave,
  ...context
}: AmountContext & { onSave: (foodId: string, grams: number) => void }) {
  const t = useTranslations("recipes");
  const tf = useTranslations("food");
  const { food } = context;
  const home = useHomeStock(food, "whole");
  return (
    <AmountStep
      {...context}
      amountLabel={food.state ? tf(`amount.${food.state}`) : t("ingredientAmount")}
      submitLabel={t("ingredientAdd")}
      extra={home.question}
      onSave={(grams) => {
        if (!home.isReady(grams)) return;
        const saved = resolve();
        home.save(saved, grams);
        onSave(saved.id, grams);
      }}
    />
  );
}
