"use client";

import { useMemo } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { Calculator, CookingPot, Plus, ScanBarcode } from "lucide-react";
import { ServingsLeft } from "@/components/pantry/servings-left";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { DiaryEntry } from "@/lib/diary/types";
import { useFoodIndex } from "@/lib/foods/all-foods";
import { searchByName, searchFoods, searchRecipes } from "@/lib/foods/search";
import type { CatalogFood, Food } from "@/lib/foods/types";
import type { PantryItem } from "@/lib/pantry/types";
import type { Macros } from "@/lib/nutrition";
import { recipeFacts } from "@/lib/recipes/calc";
import type { Recipe } from "@/lib/recipes/types";

type Props = {
  query: string;
  onQueryChange: (query: string) => void;
  data: { foods: Food[]; usedFoods: Food[]; entries: DiaryEntry[]; recipes: Recipe[] };
  catalog: CatalogFood[];
  /** Dishes cooked for several days that are still in stock. */
  cooked?: { item: PantryItem; food: Food }[];
  onPick: (food: Food) => void;
  onPickRecipe?: (recipe: Recipe) => void;
  onCreate: () => void;
  onScan?: () => void;
  onCreateRecipe?: () => void;
  onQuickEntry?: () => void;
};

export function SearchStep({
  query,
  onQueryChange,
  data,
  catalog,
  cooked = [],
  onPick,
  onPickRecipe,
  onCreate,
  onScan,
  onCreateRecipe,
  onQuickEntry,
}: Props) {
  const t = useTranslations("search");
  const td = useTranslations("diary");
  const tf = useTranslations("food");
  const format = useFormatter();
  const n = (v: number) => format.number(v, { maximumFractionDigits: 0 });

  const { foods, entries } = data;
  const results = useMemo(
    () =>
      searchFoods(query, { foods, entries }, catalog, {
        raw: tf("stateWords.raw"),
        dry: tf("stateWords.dry"),
        cooked: tf("stateWords.cooked"),
      }),
    [query, foods, entries, catalog, tf],
  );
  const index = useFoodIndex(data);
  const recipes = onPickRecipe ? searchRecipes(query, data.recipes, entries) : [];
  const dishes = searchByName(
    query,
    cooked.map((c) => ({ ...c, name: c.food.name })),
  );
  const total = (m: Macros) =>
    td("mealTotal", { kcal: n(m.kcal), protein: n(m.protein), fat: n(m.fat), carbs: n(m.carbs) });
  const searching = query.trim() !== "";

  return (
    <div className="grid min-w-0 gap-3">
      {/* The whole window scrolls, as one list; the field stays in view. */}
      <div className="bg-background sticky -top-6 z-10 -mx-6 -my-2 px-6 py-2">
        <Input
          autoFocus
          type="search"
          enterKeyHint="search"
          autoComplete="off"
          aria-label={t("label")}
          placeholder={t("placeholder")}
          value={query}
          onChange={(e) => {
            onQueryChange(e.target.value);
            // The best matches are at the top.
            e.target.closest("[data-slot=dialog-content]")?.scrollTo({ top: 0 });
          }}
        />
      </div>

      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="outline" size="sm" onClick={onCreate}>
          <Plus />
          {t("create")}
        </Button>
        {onScan && (
          <Button type="button" variant="outline" size="sm" onClick={onScan}>
            <ScanBarcode />
            {t("scan")}
          </Button>
        )}
        {onCreateRecipe && (
          <Button type="button" variant="outline" size="sm" onClick={onCreateRecipe}>
            <CookingPot />
            {t("createRecipe")}
          </Button>
        )}
        {onQuickEntry && (
          <Button type="button" variant="outline" size="sm" onClick={onQuickEntry}>
            <Calculator />
            {t("quickEntry")}
          </Button>
        )}
      </div>

      {catalog.length === 0 && <p className="text-muted-foreground text-sm">{t("noCatalog")}</p>}

      {dishes.length > 0 && (
        <section>
          <p className="text-muted-foreground text-sm">{t("cooked")}</p>
          <ul className="divide-y" aria-label={t("cooked")}>
            {dishes.map(({ item, food }) => (
              <li key={item.id}>
                <button
                  type="button"
                  className="hover:bg-accent focus-visible:bg-accent w-full rounded-sm px-1 py-2 text-left text-sm outline-none"
                  onClick={() => onPick(food)}
                >
                  <span className="block break-words">{food.name}</span>
                  <span className="text-muted-foreground block text-xs tabular-nums">
                    <ServingsLeft item={item} food={food} /> · {total(food)}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {recipes.length > 0 && (
        <section>
          <p className="text-muted-foreground text-sm">{t("recipes")}</p>
          <ul className="divide-y" aria-label={t("recipes")}>
            {recipes.map((recipe) => {
              const facts = recipeFacts(recipe, index);
              return (
                <li key={recipe.id}>
                  <button
                    type="button"
                    className="hover:bg-accent focus-visible:bg-accent w-full rounded-sm px-1 py-2 text-left text-sm outline-none"
                    onClick={() => onPickRecipe?.(recipe)}
                  >
                    <span className="block break-words">{recipe.name}</span>
                    <span className="text-muted-foreground block text-xs tabular-nums">
                      {t("perServing", { total: total(facts.perServing) })}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {results.length > 0 ? (
        <>
          {!searching && <p className="text-muted-foreground text-sm">{t("recent")}</p>}
          <ul className="divide-y" aria-label={searching ? t("results") : t("recent")}>
            {results.map((food) => (
              <li key={food.id}>
                <button
                  type="button"
                  className="hover:bg-accent focus-visible:bg-accent w-full rounded-sm px-1 py-2 text-left text-sm outline-none"
                  onClick={() => onPick(food)}
                >
                  <span className="block break-words">
                    {food.name}
                    {food.state && <span className="text-muted-foreground"> · {tf(`stateWeight.${food.state}`)}</span>}
                  </span>
                  <span className="text-muted-foreground block text-xs tabular-nums">
                    {food.brand && `${food.brand} · `}
                    {total(food)}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </>
      ) : recipes.length > 0 || dishes.length > 0 ? null : (
        <p className="text-muted-foreground py-2 text-sm" role="status">
          {searching ? t("nothing") : t("start")}
        </p>
      )}
    </div>
  );
}
