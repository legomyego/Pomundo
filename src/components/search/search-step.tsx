"use client";

import { useMemo } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { Calculator, Plus, ScanBarcode } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { DiaryEntry } from "@/lib/diary/types";
import { searchFoods } from "@/lib/foods/search";
import type { CatalogFood, Food } from "@/lib/foods/types";

type Props = {
  query: string;
  onQueryChange: (query: string) => void;
  data: { foods: Food[]; entries: DiaryEntry[] };
  catalog: CatalogFood[];
  onPick: (food: Food) => void;
  onCreate: () => void;
  onScan: () => void;
  onQuickEntry: () => void;
};

export function SearchStep({ query, onQueryChange, data, catalog, onPick, onCreate, onScan, onQuickEntry }: Props) {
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
  const searching = query.trim() !== "";

  return (
    <div className="grid min-w-0 gap-3">
      <Input
        autoFocus
        type="search"
        enterKeyHint="search"
        autoComplete="off"
        aria-label={t("label")}
        placeholder={t("placeholder")}
        value={query}
        onChange={(e) => onQueryChange(e.target.value)}
      />

      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="outline" size="sm" onClick={onCreate}>
          <Plus />
          {t("create")}
        </Button>
        <Button type="button" variant="outline" size="sm" onClick={onScan}>
          <ScanBarcode />
          {t("scan")}
        </Button>
        <Button type="button" variant="outline" size="sm" onClick={onQuickEntry}>
          <Calculator />
          {t("quickEntry")}
        </Button>
      </div>

      {catalog.length === 0 && <p className="text-muted-foreground text-sm">{t("noCatalog")}</p>}

      {results.length > 0 ? (
        <>
          {!searching && <p className="text-muted-foreground text-sm">{t("recent")}</p>}
          <ul className="max-h-[50dvh] divide-y overflow-y-auto" aria-label={searching ? t("results") : t("recent")}>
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
                    {td("mealTotal", {
                      kcal: n(food.kcal),
                      protein: n(food.protein),
                      fat: n(food.fat),
                      carbs: n(food.carbs),
                    })}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </>
      ) : (
        <p className="text-muted-foreground py-2 text-sm" role="status">
          {searching ? t("nothing") : t("start")}
        </p>
      )}
    </div>
  );
}
