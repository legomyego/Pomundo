"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { ChevronLeft, Trash2 } from "lucide-react";
import { useMacroLine } from "@/components/diary/macro-line";
import { IngredientAmount, IngredientList, type IngredientLine } from "@/components/recipes/ingredient-list";
import { FoodDialog, type FoodDialogStart } from "@/components/search/search-dialog";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { FormError } from "@/components/ui/form-error";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useDraft } from "@/lib/drafts";
import type { FoodIndex } from "@/lib/foods/all-foods";
import { MAX_DISH_GRAMS, MAX_SERVINGS } from "@/lib/max-amounts";
import { formatInput, parseNumber } from "@/lib/numbers";
import { recipeActions } from "@/lib/recipes/actions";
import { recipeFacts } from "@/lib/recipes/calc";
import type { Recipe, RecipeInput } from "@/lib/recipes/types";
import { resolveId } from "@/lib/store/store";

/** The recipe as it is typed. */
export type RecipeFields = {
  name: string;
  servings: string;
  totalGrams: string;
  notes: string;
  lines: IngredientLine[];
};

const toFields = (recipe: RecipeInput | null): RecipeFields => ({
  name: recipe?.name ?? "",
  servings: formatInput(recipe?.servings ?? 1),
  totalGrams: formatInput(recipe?.totalGrams ?? null),
  notes: recipe?.notes ?? "",
  lines: recipe?.items.map((i, key) => ({ key, foodId: i.foodId, grams: formatInput(i.grams) })) ?? [],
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
  const td = useTranslations("drafts");
  const line = useMacroLine();
  const draft = useDraft(draftKey, toFields(recipe), toFields(recipe ?? start));
  const { name, servings, totalGrams, notes, lines } = draft.value;
  const edit = (patch: Partial<RecipeFields>) => draft.set((fields) => ({ ...fields, ...patch }));
  const setLines = (change: (lines: IngredientLine[]) => IngredientLine[]) =>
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
      parsedLines.every((l) => l.value > 0 && l.value <= MAX_DISH_GRAMS) &&
      parsedServings > 0 &&
      parsedServings <= MAX_SERVINGS &&
      (parsedTotal === null || (parsedTotal > 0 && parsedTotal <= MAX_DISH_GRAMS));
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

        <IngredientList
          lines={parsedLines}
          foods={foods}
          invalid={invalid}
          onGrams={(key, grams) => setLines((all) => all.map((l) => (l.key === key ? { ...l, grams } : l)))}
          onRemove={(key) => setLines((all) => all.filter((l) => l.key !== key))}
          onAdd={() => setPicking("search")}
        />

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
          <Textarea id="recipe-notes" rows={3} value={notes} onChange={(e) => edit({ notes: e.target.value })} />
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

        {invalid && <FormError>{t("invalid")}</FormError>}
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
                { key: Math.max(-1, ...all.map((l) => l.key)) + 1, foodId, grams: formatInput(grams) },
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
