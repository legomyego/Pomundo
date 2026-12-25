"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { LINES_DRAFT, LinkReview, type PageLine } from "@/components/recipes/link-review";
import { Button } from "@/components/ui/button";
import { FormError } from "@/components/ui/form-error";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { removeDraft, useDraft } from "@/lib/drafts";
import { useCatalog } from "@/lib/foods/catalog";
import { formatInput } from "@/lib/numbers";
import { createMatcher, isSeasoning, parseIngredientLine } from "@/lib/recipes/ingredient";
import type { PageRecipe } from "@/lib/recipes/page";
import type { RecipeInput } from "@/lib/recipes/types";
import type { AppData } from "@/lib/store/data";

const ERRORS = ["invalid", "refused", "no_recipe", "signed_out", "limit", "unavailable"] as const;
type LoadError = (typeof ERRORS)[number];

/** What was typed here, and the recipe that was read. */
export const LINK_DRAFT = "recipe-link";

type Page = { recipe: PageRecipe; source: string | null; lines: PageLine[] };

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
    const lines = recipe.ingredients.flatMap((text, key): PageLine[] => {
      const line = parseIngredientLine(text);
      if (!line) return [];
      const seasoning = isSeasoning(line);
      const found = seasoning ? null : find(line.name);
      return [
        {
          key,
          text: line.text,
          name: line.name,
          grams: formatInput(line.grams),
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
      <LinkReview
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
        {error && <FormError>{t(`errors.${error}`)}</FormError>}
      </form>

      <form className="grid gap-2" onSubmit={handlePaste}>
        <Label htmlFor="recipe-paste">{t("paste")}</Label>
        <Textarea
          id="recipe-paste"
          rows={6}
          placeholder={t("pastePlaceholder")}
          value={pasted}
          onChange={(e) => edit({ pasted: e.target.value })}
        />
        <Button type="submit" variant="outline" disabled={pasted.trim() === ""}>
          {t("read")}
        </Button>
      </form>
    </section>
  );
}
