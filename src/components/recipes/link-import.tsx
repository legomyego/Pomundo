"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { FoodPicker, type PickRequest } from "@/components/import/food-picker";
import { HomeChecklist } from "@/components/pantry/home-checklist";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { removeDraft, useDraft } from "@/lib/drafts";
import { useFoodIndex } from "@/lib/foods/all-foods";
import { useCatalog } from "@/lib/foods/catalog";
import type { Food } from "@/lib/foods/types";
import { parseNumber } from "@/lib/numbers";
import { homeRows } from "@/lib/pantry/at-home";
import { createMatcher, isSeasoning, parseIngredientLine } from "@/lib/recipes/ingredient";
import type { PageRecipe } from "@/lib/recipes/page";
import type { RecipeInput } from "@/lib/recipes/types";
import type { AppData } from "@/lib/store/data";

const ERRORS = ["invalid", "refused", "no_recipe", "signed_out", "limit", "unavailable"] as const;
type LoadError = (typeof ERRORS)[number];

/** What was typed here, and the recipe that was read. */
export const LINK_DRAFT = "recipe-link";
const LINES_DRAFT = "recipe-link/lines";

type Line = {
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

type Page = { recipe: PageRecipe; source: string | null; lines: Line[] };

type Props = {
  data: AppData;
  onClose: () => void;
  onReady: (recipe: RecipeInput) => void;
};

async function load(url: string): Promise<PageRecipe | LoadError> {
  try {
    const response = await fetch(`/api/recipes/page?url=${encodeURIComponent(url)}`);
    const body = await response.json();
    if (response.ok) return body as PageRecipe;
    return ERRORS.find((e) => e === body.error) ?? "unavailable";
  } catch {
    return "unavailable";
  }
}

/** A recipe from a page or a pasted list. The products are checked here, the rest in the recipe editor. */
export function LinkImport({ data, onClose, onReady }: Props) {
  const t = useTranslations("recipeLink");
  const catalog = useCatalog();
  const draft = useDraft<{ url: string; pasted: string; page: Page | null }>(LINK_DRAFT, {
    url: "",
    pasted: "",
    page: null,
  });
  const { url, pasted, page } = draft.value;
  const edit = (patch: Partial<typeof draft.value>) => draft.set((all) => ({ ...all, ...patch }));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<LoadError | "nothing" | null>(null);

  function setPage(next: Page | null) {
    removeDraft(LINES_DRAFT);
    edit({ page: next });
  }

  /** The recipe goes on to the editor, or is given up. */
  function finish() {
    draft.clear();
    removeDraft(LINES_DRAFT);
  }

  function show(recipe: PageRecipe, source: string | null) {
    const find = createMatcher(data.foods, catalog);
    const lines = recipe.ingredients.flatMap((text, key): Line[] => {
      const line = parseIngredientLine(text);
      if (!line) return [];
      const seasoning = isSeasoning(line);
      const found = seasoning ? null : find(line.name);
      return [
        {
          key,
          text: line.text,
          name: line.name,
          grams: line.grams === null ? "" : String(line.grams).replace(".", ","),
          approximate: line.approximate,
          food: found?.food ?? null,
          unsure: found !== null && !found.sure,
          seasoning,
          used: !seasoning,
        },
      ];
    });
    if (lines.length === 0) setError("nothing");
    else setPage({ recipe, source, lines });
  }

  async function handleLoad(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const result = await load(url);
    setBusy(false);
    if (typeof result === "string") setError(result);
    else show(result, url.trim());
  }

  function handlePaste(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    show({ name: "", servings: null, ingredients: pasted.split("\n"), steps: [] }, url.trim() || null);
  }

  function cancel() {
    finish();
    onClose();
  }

  if (page) {
    return (
      <Review
        {...page}
        data={data}
        onBack={() => setPage(null)}
        onReady={(recipe) => {
          finish();
          onReady(recipe);
        }}
      />
    );
  }

  return (
    <section className="space-y-6">
      <header className="flex items-center justify-between gap-2">
        <h1 className="text-2xl font-semibold">{t("title")}</h1>
        <Button variant="ghost" size="sm" onClick={cancel}>
          {t("cancel")}
        </Button>
      </header>

      <form className="grid gap-2" onSubmit={handleLoad}>
        <Label htmlFor="recipe-url">{t("url")}</Label>
        <Input
          id="recipe-url"
          inputMode="url"
          autoComplete="off"
          autoCapitalize="none"
          placeholder="https://"
          value={url}
          onChange={(e) => edit({ url: e.target.value })}
        />
        <Button type="submit" disabled={busy || url.trim() === ""}>
          {t(busy ? "loading" : "load")}
        </Button>
        {error && (
          <p className="text-destructive text-sm" role="alert">
            {t(`errors.${error}`)}
          </p>
        )}
      </form>

      <form className="grid gap-2" onSubmit={handlePaste}>
        <Label htmlFor="recipe-paste">{t("paste")}</Label>
        <textarea
          id="recipe-paste"
          rows={6}
          placeholder={t("pastePlaceholder")}
          value={pasted}
          onChange={(e) => edit({ pasted: e.target.value })}
          className="border-input focus-visible:border-ring focus-visible:ring-ring/50 w-full rounded-md border bg-transparent px-3 py-2 text-base shadow-xs outline-none focus-visible:ring-[3px] md:text-sm"
        />
        <Button type="submit" variant="outline" disabled={pasted.trim() === ""}>
          {t("read")}
        </Button>
      </form>
    </section>
  );
}

type ReviewProps = {
  data: AppData;
  recipe: PageRecipe;
  source: string | null;
  lines: Line[];
  onBack: () => void;
  onReady: (recipe: RecipeInput) => void;
};

function Review({ data, recipe, source, lines: initial, onBack, onReady }: ReviewProps) {
  const t = useTranslations("recipeLink");
  const tf = useTranslations("food");
  const { value: lines, set: setLines } = useDraft(LINES_DRAFT, initial);
  const th = useTranslations("home");
  const foods = useFoodIndex(data);
  /** The products are checked, and now it is asked which of them are at home. */
  const [asking, setAsking] = useState(false);
  const [picking, setPicking] = useState<{ key: number; request: PickRequest } | null>(null);

  const update = (key: number, patch: Partial<Line>) =>
    setLines((all) => all.map((l) => (l.key === key ? { ...l, ...patch } : l)));
  const grams = (l: Line) => parseNumber(l.grams) ?? 0;
  const ready = lines.filter((l) => l.used && l.food && grams(l) > 0);
  const left = lines.filter((l) => l.used && !ready.includes(l));

  const unknown = homeRows(ready.map((l) => ({ food: l.food!, grams: grams(l) })), data.pantry, foods);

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
              <input
                type="checkbox"
                className="accent-primary mt-0.5 size-4 shrink-0"
                checked={l.used}
                onChange={(e) => update(l.key, { used: e.target.checked })}
              />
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
                    {l.food ? l.food.name : t("choose")}
                    {l.food?.state && (
                      <span className="text-muted-foreground"> · {tf(`stateWeight.${l.food.state}`)}</span>
                    )}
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
        <Button type="button" className="flex-1" disabled={ready.length === 0}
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
