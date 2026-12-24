"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Plus } from "lucide-react";
import { useMacroLine } from "@/components/diary/macro-line";
import { RecipeEditor } from "@/components/recipes/recipe-editor";
import { SyncStatus } from "@/components/sync/sync-status";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { useFoodIndex } from "@/lib/foods/all-foods";
import { recipeFacts } from "@/lib/recipes/calc";
import { useAppData } from "@/lib/store/store";

export function RecipesView() {
  const t = useTranslations("recipes");
  const td = useTranslations("diary");
  const line = useMacroLine();
  const data = useAppData();
  const foods = useFoodIndex(data);
  /** null = the list, "new" or an id = the editor. */
  const [editing, setEditing] = useState<string | null>(null);

  if (!data) return <p className="text-muted-foreground py-8 text-center text-sm">{td("loading")}</p>;

  if (editing) {
    return (
      <RecipeEditor
        recipe={data.recipes.find((r) => r.id === editing) ?? null}
        foods={foods}
        onClose={() => setEditing(null)}
      />
    );
  }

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

      {recipes.length === 0 ? (
        <p className="text-muted-foreground text-sm">{t("empty")}</p>
      ) : (
        <ul className="space-y-3">
          {recipes.map((recipe) => {
            const facts = recipeFacts(recipe, foods);
            return (
              <li key={recipe.id}>
                <button type="button" className="w-full text-left" onClick={() => setEditing(recipe.id)}>
                  <Card className="hover:bg-accent gap-1 px-4">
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
                  </Card>
                </button>
              </li>
            );
          })}
        </ul>
      )}
      <SyncStatus className="text-center" />
    </section>
  );
}
