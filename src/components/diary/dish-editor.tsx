"use client";

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { RecipeEditor } from "@/components/recipes/recipe-editor";
import { replaceWithDish } from "@/lib/diary/to-dish";
import { loadDraft, RECIPE_DRAFT, removeDraft, saveDraft } from "@/lib/drafts";
import type { FoodIndex } from "@/lib/foods/all-foods";
import { newId } from "@/lib/ids";
import type { Recipe, RecipeInput } from "@/lib/recipes/types";

/** The dish being made in the diary, so that the tab opens where it was left. */
const OPEN_KEY = "diary/dish";

export type OpenDish = {
  /** The recipe itself is a usual draft, which the list of recipes shows too. */
  draftKey: string;
  date: string;
  mealId: string;
  start: RecipeInput | null;
  /** What the dish is made of. Empty = a new dish, which goes into the meal once it is saved. */
  entryIds: string[];
  /** The dish takes the place of these entries. */
  replace: boolean;
};

export function newDish(dish: Pick<OpenDish, "date" | "mealId" | "start" | "entryIds">): OpenDish {
  const open = { ...dish, draftKey: `${RECIPE_DRAFT}new-${newId()}`, replace: dish.entryIds.length > 0 };
  saveDraft(OPEN_KEY, open);
  return open;
}

/** null = none, or its draft was saved or deleted among the recipes. */
export function loadOpenDish(): OpenDish | null {
  const open = loadDraft<OpenDish>(OPEN_KEY);
  return open && loadDraft(open.draftKey) ? open : null;
}

type Props = {
  dish: OpenDish;
  foods: FoodIndex;
  mealName: string;
  onClose: () => void;
  /** replaced = the dish is in the diary now instead of its products. */
  onSaved: (recipe: Recipe, replaced: boolean) => void;
};

/** Makes a recipe without leaving the diary: of the foods of a meal, or a new one to be eaten. */
export function DishEditor({ dish, foods, mealName, onClose, onSaved }: Props) {
  const t = useTranslations("dish");
  const [replace, setReplace] = useState(dish.replace);
  const fromEntries = dish.entryIds.length > 0;

  // It takes the place of a long diary: start at the top, and come back to the top, where the result is told.
  useEffect(() => {
    window.scrollTo(0, 0);
    return () => {
      window.scrollTo(0, 0);
    };
  }, []);

  return (
    <RecipeEditor
      draftKey={dish.draftKey}
      recipe={null}
      start={dish.start}
      foods={foods}
      disposable
      backLabel={t("back")}
      onClose={() => {
        removeDraft(OPEN_KEY);
        onClose();
      }}
      onSaved={(recipe) => {
        removeDraft(OPEN_KEY);
        onSaved(recipe, fromEntries && replace && replaceWithDish(dish.entryIds, recipe, foods));
      }}
    >
      {fromEntries ? (
        <div className="grid gap-2">
          <p className="text-muted-foreground text-xs">{t("more")}</p>
          <label className="flex items-start gap-2 text-sm">
            <input
              type="checkbox"
              className="accent-primary mt-0.5 size-4 shrink-0"
              checked={replace}
              onChange={(e) => {
                setReplace(e.target.checked);
                saveDraft(OPEN_KEY, { ...dish, replace: e.target.checked } satisfies OpenDish);
              }}
            />
            <span>
              {t("replace")}
              <span className="text-muted-foreground block text-xs">
                {replace ? t("replaceHint", { meal: mealName }) : t("keepHint")}
              </span>
            </span>
          </label>
        </div>
      ) : (
        <p className="text-muted-foreground text-sm">{t("newHint", { meal: mealName })}</p>
      )}
    </RecipeEditor>
  );
}
