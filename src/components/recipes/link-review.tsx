"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { FoodName } from "@/components/diary/food-name";
import { FoodPicker, type PickRequest } from "@/components/import/food-picker";
import { HomeChecklist } from "@/components/pantry/home-checklist";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { useDraft } from "@/lib/drafts";
import { useFoodIndex } from "@/lib/foods/all-foods";
import type { Food } from "@/lib/foods/types";
import { parseNumber } from "@/lib/numbers";
import { homeRows } from "@/lib/pantry/at-home";
import type { PageRecipe } from "@/lib/recipes/page";
import type { RecipeInput } from "@/lib/recipes/types";
import type { AppData } from "@/lib/store/data";

export const LINES_DRAFT = "recipe-link/lines";

/** A line of the page and the food found for it. */
export type PageLine = {
  key: number;
  text: string;
  name: string;
  grams: string;
  approximate: boolean;
  food: Food | null;
  /** The food was not named exactly like this, so it has to be looked at. */
  unsure: boolean;
  /** Water, salt and the like: nothing is lost without them. */
  seasoning: boolean;
  used: boolean;
};

type Props = {
  data: AppData;
  recipe: PageRecipe;
  source: string | null;
  lines: PageLine[];
  onBack: () => void;
  onReady: (recipe: RecipeInput) => void;
};

/** Which food each line of the recipe is, and what of it is at home. */
export function LinkReview({ data, recipe, source, lines: initial, onBack, onReady }: Props) {
  const t = useTranslations("recipeLink");
  const { value: lines, set: setLines } = useDraft(LINES_DRAFT, initial);
  const th = useTranslations("home");
  const foods = useFoodIndex(data);
  /** The products are checked, and now it is asked which of them are at home. */
  const [asking, setAsking] = useState(false);
  const [picking, setPicking] = useState<{ key: number; request: PickRequest } | null>(null);

  const update = (key: number, patch: Partial<PageLine>) =>
    setLines((all) => all.map((l) => (l.key === key ? { ...l, ...patch } : l)));
  const grams = (l: PageLine) => parseNumber(l.grams) ?? 0;
  const ready = lines.filter((l) => l.used && l.food && grams(l) > 0);
  const left = lines.filter((l) => l.used && !ready.includes(l));

  const unknown = homeRows(
    ready.map((l) => ({ food: l.food!, grams: grams(l) })),
    data.pantry,
    foods,
  );

  function finish() {
    const items = ready.map((l) => ({ foodId: l.food!.id, grams: grams(l) }));
    const notes = [recipe.steps.join("\n"), source].filter(Boolean).join("\n\n");
    onReady({ name: recipe.name, servings: recipe.servings ?? 1, totalGrams: null, notes: notes || null, items });
  }

  if (asking) {
    return (
      <section className="space-y-4">
        <header>
          <h1 className="text-2xl font-semibold break-words">{th("title")}</h1>
          <p className="text-muted-foreground text-sm">{th("hint")}</p>
        </header>
        <HomeChecklist
          rows={unknown}
          foods={foods}
          onBack={() => setAsking(false)}
          backLabel={t("back")}
          submitLabel={t("next")}
          onDone={finish}
        />
      </section>
    );
  }

  return (
    <section className="space-y-4">
      <header>
        <h1 className="text-2xl font-semibold break-words">{recipe.name || t("title")}</h1>
        <p className="text-muted-foreground text-sm">{t("reviewHint")}</p>
      </header>

      <ul className="divide-y">
        {lines.map((l) => (
          <li key={l.key} className="grid gap-2 py-3">
            <label className="flex items-start gap-2 text-sm">
              <Checkbox checked={l.used} onCheckedChange={(on) => update(l.key, { used: on })} />
              <span className="min-w-0 break-words">
                {l.text}
                {l.seasoning && !l.used && (
                  <span className="text-muted-foreground block text-xs">{t("seasoning")}</span>
                )}
              </span>
            </label>
            {l.used && (
              <div className="flex items-center gap-2 pl-6">
                <Button
                  type="button"
                  variant="outline"
                  className="h-auto min-h-9 min-w-0 flex-1 justify-start text-left whitespace-normal"
                  onClick={() =>
                    setPicking({
                      key: l.key,
                      request: {
                        product: { key: String(l.key), name: l.name, state: null, unit: "g", mealCount: 1 },
                        estimate: null,
                      },
                    })
                  }
                >
                  <span className="min-w-0 break-words">
                    <FoodName name={l.food ? l.food.name : t("choose")} state={l.food?.state} />
                    {l.unsure && <span className="text-destructive block text-xs">{t("unsure")}</span>}
                  </span>
                </Button>
                <span className="w-20 shrink-0">
                  <Input
                    inputMode="decimal"
                    autoComplete="off"
                    className="text-right"
                    aria-label={t("grams", { name: l.name })}
                    placeholder={t("g")}
                    value={l.grams}
                    aria-invalid={!(grams(l) > 0) || undefined}
                    onChange={(e) => update(l.key, { grams: e.target.value, approximate: false })}
                  />
                  {l.approximate && (
                    <span className="text-muted-foreground block text-right text-xs">{t("approximate")}</span>
                  )}
                </span>
              </div>
            )}
          </li>
        ))}
      </ul>

      {left.length > 0 && (
        <p className="text-destructive text-sm" role="status">
          {t("left", { count: left.length })}
        </p>
      )}
      <div className="flex gap-2">
        <Button type="button" variant="outline" className="flex-1" onClick={onBack}>
          {t("back")}
        </Button>
        <Button
          type="button"
          className="flex-1"
          disabled={ready.length === 0}
          onClick={() => (unknown.length > 0 ? setAsking(true) : finish())}
        >
          {t("next")}
        </Button>
      </div>

      <FoodPicker
        request={picking?.request ?? null}
        onClose={() => setPicking(null)}
        onPick={(_, food) => picking && update(picking.key, { food, unsure: false })}
      />
    </section>
  );
}
