"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { CookingPot, Link2, Plus } from "lucide-react";
import { useMacroLine } from "@/components/diary/macro-line";
import { CookDialog } from "@/components/pantry/cook-dialog";
import { ServingsLeft } from "@/components/pantry/servings-left";
import { usePrice } from "@/components/pantry/use-price";
import { LinkImport } from "@/components/recipes/link-import";
import { RecipeEditor } from "@/components/recipes/recipe-editor";
import { SyncStatus } from "@/components/sync/sync-status";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { useFoodIndex } from "@/lib/foods/all-foods";
import { priceList, servingCost } from "@/lib/pantry/cost";
import { cookedItem } from "@/lib/pantry/stock";
import { recipeFacts } from "@/lib/recipes/calc";
import type { RecipeInput } from "@/lib/recipes/types";
import { useAppData } from "@/lib/store/store";

export function RecipesView() {
  const t = useTranslations("recipes");
  const tl = useTranslations("recipeLink");
  const tc = useTranslations("cooking");
  const price = usePrice();
  const td = useTranslations("diary");
  const line = useMacroLine();
  const data = useAppData();
  const foods = useFoodIndex(data);
  /** null = the list, "new" or an id = the editor. */
  const [editing, setEditing] = useState<string | null>(null);

  const [importing, setImporting] = useState(false);
  /** Read from a link, not saved yet. */
  const [draft, setDraft] = useState<RecipeInput | null>(null);
  /** Recipe that was cooked. */
  const [cooking, setCooking] = useState<string | null>(null);

  if (!data) return <p className="text-muted-foreground py-8 text-center text-sm">{td("loading")}</p>;

  if (importing) {
    return (
      <LinkImport
        data={data}
        onClose={() => setImporting(false)}
        onReady={(recipe) => {
          setDraft(recipe);
          setImporting(false);
          setEditing("new");
        }}
      />
    );
  }

  if (editing) {
    return (
      <RecipeEditor
        recipe={data.recipes.find((r) => r.id === editing) ?? null}
        draft={draft}
        foods={foods}
        onClose={() => {
          setEditing(null);
          setDraft(null);
        }}
      />
    );
  }

  const prices = priceList(data, foods);
  const recipes = [...data.recipes].sort((a, b) => a.name.localeCompare(b.name));
  return (
    <section className="space-y-4">
      <header className="flex items-center justify-between gap-2">
        <h1 className="text-2xl font-semibold">{t("title")}</h1>
        <Button size="sm" onClick={() => setEditing("new")}>
          <Plus />
          {t("new")}
        </Button>
      </header>
      <Button variant="outline" className="w-full" onClick={() => setImporting(true)}>
        <Link2 />
        {tl("open")}
      </Button>

      {recipes.length === 0 ? (
        <p className="text-muted-foreground text-sm">{t("empty")}</p>
      ) : (
        <ul className="space-y-3">
          {recipes.map((recipe) => {
            const facts = recipeFacts(recipe, foods);
            const cost = servingCost(recipe, prices, foods);
            const ready = cookedItem(recipe.id, data.pantry, foods);
            const readyFood = ready && foods.get(ready.foodId);
            return (
              <li key={recipe.id}>
                <Card className="gap-2 px-4">
                  <button
                    type="button"
                    className="grid w-full gap-1 text-left hover:opacity-80"
                    onClick={() => setEditing(recipe.id)}
                  >
                    <span className="font-semibold break-words">{recipe.name}</span>
                    <span className="text-sm tabular-nums">
                      {t("perServing", { grams: Math.round(facts.servingGrams) })}: {line(facts.perServing)}
                    </span>
                    <span className="text-muted-foreground text-xs tabular-nums">
                      {t("per100")}: {line(facts.per100)} · {t("servingsCount", { n: recipe.servings })}
                    </span>
                    {facts.missing > 0 && (
                      <span className="text-destructive text-xs">{t("missing", { count: facts.missing })}</span>
                    )}
                    {cost && (
                      <span className="text-muted-foreground text-xs">
                        {tc("cost", { price: price(cost.cents) })}
                        {cost.unpriced.length > 0 && ` ${tc("costWithout", { foods: cost.unpriced.join(", ") })}`}
                      </span>
                    )}
                  </button>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm">
                      {ready && readyFood && (
                        <>
                          {tc("inStock")}: <ServingsLeft item={ready} food={readyFood} />
                        </>
                      )}
                    </span>
                    <Button variant="outline" size="sm" onClick={() => setCooking(recipe.id)}>
                      <CookingPot />
                      {tc("open")}
                    </Button>
                  </div>
                </Card>
              </li>
            );
          })}
        </ul>
      )}
      {cooking && <CookDialog open onClose={() => setCooking(null)} recipeId={cooking} data={data} foods={foods} />}
      <SyncStatus className="text-center" />
    </section>
  );
}
