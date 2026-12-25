"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { FoodPicker, type PickRequest } from "@/components/import/food-picker";
import { MealList, type MealRow } from "@/components/import/meal-list";
import { ProductList, type ProductRow } from "@/components/import/product-list";
import { SourceCard } from "@/components/import/source-card";
import { SyncStatus } from "@/components/sync/sync-status";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { diaryActions } from "@/lib/diary/local-store";
import type { MealSlot } from "@/lib/diary/types";
import { removeDraft, useDraft } from "@/lib/drafts";
import { useCatalog } from "@/lib/foods/catalog";
import type { Food } from "@/lib/foods/types";
import { parseNumber } from "@/lib/numbers";
import { sumMacros } from "@/lib/nutrition";
import { parseComposition, type Unit } from "@/lib/sheet-import/composition";
import { indexFoods, matchFood, stems } from "@/lib/sheet-import/match";
import {
  estimateFromRest,
  findImported,
  listProducts,
  planMeal,
  toEntries,
  type Link as FoodLink,
  type Product,
} from "@/lib/sheet-import/plan";
import type { Sheet } from "@/lib/sheet-import/table";
import { databaseMealName } from "@/lib/store/import";
import type { AppData } from "@/lib/store/data";
import { useMealName } from "@/components/diary/meal-name";
import { useAppData } from "@/lib/store/store";
import { useSyncStatus } from "@/lib/store/sync";

const SPOON_GRAMS: Partial<Record<Unit, string>> = { tablespoon: "15", teaspoon: "5" };
const EGG_GRAMS = "50"; // a medium egg without the shell
const [EGG] = stems("яйцо");

function defaultUnitGrams({ unit, name }: Product): string {
  return SPOON_GRAMS[unit] ?? (stems(name).has(EGG) ? EGG_GRAMS : "");
}

/** "Приём 2" goes to the second meal of the day, "Обед" to the meal with this name. */
function defaultSlot(label: string, meals: MealSlot[], names: string[]): string {
  const byName = names.findIndex((name) => name.toLowerCase() === label.toLowerCase());
  const byNumber = Number(/(\d+)\s*$/.exec(label)?.[1] ?? 1) - 1;
  return (meals[byName] ?? meals[byNumber] ?? meals[meals.length - 1]).id;
}

const CHOICES_DRAFT = "import/choices";

export function ImportView() {
  const t = useTranslations("import");
  const td = useTranslations("diary");
  const data = useAppData();
  return (
    <section className="space-y-4">
      <h1 className="text-2xl font-semibold">{t("title")}</h1>
      {data ? (
        <Import key={data.ownerId} data={data} />
      ) : (
        <p className="text-muted-foreground text-sm">{td("loading")}</p>
      )}
    </section>
  );
}

function Import({ data }: { data: AppData }) {
  const t = useTranslations("import");
  // An object, because an empty draft is no draft.
  const draft = useDraft<{ sheet: Sheet | null }>("import", { sheet: null });
  const { sheet } = draft.value;
  const [added, setAdded] = useState<{ meals: number; entryIds: string[] } | null>(null);
  const [undone, setUndone] = useState(false);

  function addMeals(entries: ReturnType<typeof toEntries>[]) {
    const all = entries.flat();
    diaryActions.importEntries(all);
    setAdded({ meals: entries.length, entryIds: all.map((e) => e.id) });
    setUndone(false);
    draft.clear();
    removeDraft(CHOICES_DRAFT);
    window.scrollTo({ top: 0 });
  }

  function reset() {
    removeDraft(CHOICES_DRAFT);
    draft.set({ sheet: null });
  }

  function undo() {
    if (!added) return;
    diaryActions.deleteEntries(added.entryIds);
    setAdded(null);
    setUndone(true);
  }

  return (
    <>
      {undone && (
        <p className="text-sm" role="status">
          {t("undone")}
        </p>
      )}
      {added && (
        <Card>
          <CardHeader>
            <CardTitle role="status">{t("done", { count: added.meals })}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4 text-sm">
            <p>{t("doneHint")}</p>
            <SyncStatus />
            <div className="flex flex-wrap gap-2">
              <Button asChild>
                <Link href="/">{t("openDiary")}</Link>
              </Button>
              <Button type="button" variant="outline" onClick={undo}>
                {t("undo")}
              </Button>
            </div>
          </CardContent>
        </Card>
      )}
      {!added && !sheet && <SourceCard onRead={(sheet) => draft.set({ sheet })} />}
      {/* Stays mounted after the import, so that undoing it brings back the linked products. */}
      {sheet && (
        <div hidden={added !== null}>
          <Review data={data} sheet={sheet} onReset={reset} onAdd={addMeals} />
        </div>
      )}
    </>
  );
}

type Choices = {
  /** null = not linked on purpose. */
  picks: Record<string, Food | null>;
  unitGrams: Record<string, string>;
  slots: Record<string, string>;
  toggled: Record<string, boolean>;
};

type ReviewProps = {
  data: AppData;
  sheet: Sheet;
  onReset: () => void;
  onAdd: (entries: ReturnType<typeof toEntries>[]) => void;
};

function Review({ data, sheet, onReset, onAdd }: ReviewProps) {
  const t = useTranslations("import");
  const tf = useTranslations("food");
  const catalog = useCatalog();
  const syncStatus = useSyncStatus();
  /** What the user decided; the rest is matched by name. */
  const choices = useDraft<Choices>(CHOICES_DRAFT, { picks: {}, unitGrams: {}, slots: {}, toggled: {} });
  const { picks, unitGrams, slots, toggled } = choices.value;
  const choose = <K extends keyof Choices>(kind: K, key: string, value: Choices[K][string]) =>
    choices.set((all) => ({ ...all, [kind]: { ...all[kind], [key]: value } }));
  const [picking, setPicking] = useState<PickRequest | null>(null);

  const meals = useMemo(() => {
    const stateWords = { raw: tf("stateWords.raw"), dry: tf("stateWords.dry"), cooked: tf("stateWords.cooked") };
    return sheet.meals.map((m) => ({ ...m, ingredients: parseComposition(m.composition, stateWords) }));
  }, [sheet, tf]);
  const products = useMemo(() => listProducts(meals), [meals]);
  const foods = useMemo(() => indexFoods(data.foods, catalog), [data.foods, catalog]);
  const matches = useMemo(
    () => new Map(products.map((p) => [p.key, matchFood(p.name, p.state, foods)])),
    [products, foods],
  );

  const gramsText = (p: Product) => unitGrams[p.key] ?? defaultUnitGrams(p);
  const foodOf = (p: Product) => (p.key in picks ? picks[p.key] : (matches.get(p.key)?.exact ?? null));
  const links = new Map<string, FoodLink>();
  for (const p of products) {
    const food = foodOf(p);
    const grams = p.unit === "g" ? 1 : parseNumber(gramsText(p));
    if (food && grams) links.set(p.key, { food, gramsPerUnit: grams });
  }

  const productRows: ProductRow[] = products.map((product) => {
    const food = foodOf(product);
    const { exact = null, guess = null } = matches.get(product.key) ?? {};
    return {
      product,
      food,
      guess: exact ?? guess,
      estimate: food || product.unit !== "g" ? null : estimateFromRest(product.key, meals, links),
      unitGrams: gramsText(product),
    };
  });

  const mealName = useMealName();
  const slotNames = data.meals.map(mealName);
  // The spreadsheet is in Russian, as the names in the database are.
  const savedNames = data.meals.map(databaseMealName);
  const labels = [...new Set(meals.map((m) => m.label))];
  const slotOf = (label: string) =>
    data.meals.some((m) => m.id === slots[label]) ? slots[label] : defaultSlot(label, data.meals, savedNames);

  const imported = findImported(meals, data.entries, data.ownerId);
  const mealRows: MealRow[] = meals.map((meal) => {
    // Imported entries keep the text of the sheet. Anything else that day may be the same meal.
    const others = data.entries.filter((e) => e.date === meal.date && !e.sourceText);
    const isImported = imported.has(meal.key);
    const hasSlot = data.meals.length > 0;
    return {
      planned: planMeal(meal, links),
      slotName: hasSlot ? slotNames[data.meals.findIndex((m) => m.id === slotOf(meal.label))] : meal.label,
      selected: !isImported && (toggled[meal.key] ?? others.length === 0),
      imported: isImported,
      dayKcal: others.length > 0 ? sumMacros(others).kcal : null,
    };
  });
  const selected = mealRows.filter((r) => r.selected);

  // The browser copy must be up to date: that is how meals imported on another device are noticed.
  const ready = syncStatus === "synced" || syncStatus === "not_configured";

  function add() {
    const places = new Map<string, number>();
    onAdd(
      selected.map(({ planned }) => {
        const order = places.get(planned.meal.date) ?? 0;
        places.set(planned.meal.date, order + 1);
        return toEntries(planned, slotOf(planned.meal.label), order, data.ownerId);
      }),
    );
  }

  return (
    <div className="space-y-4">
      <Button type="button" variant="outline" size="sm" onClick={onReset}>
        {t("another")}
      </Button>

      {sheet.problems.length > 0 && (
        <div className="text-destructive text-sm" role="alert">
          <p>{t("problems")}</p>
          <ul className="list-disc pl-5">
            {sheet.problems.map((p) => (
              <li key={p.row}>{t(`problem.${p.reason}`, { row: p.row })}</li>
            ))}
          </ul>
        </div>
      )}

      {data.meals.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>{t("slots")}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            {labels.map((label, i) => (
              <div key={label} className="flex items-center justify-between gap-3">
                <Label htmlFor={`slot-${i}`} className="min-w-0 break-words">
                  {label || t("noLabel")}
                </Label>
                <select
                  id={`slot-${i}`}
                  className="border-input bg-background h-9 w-1/2 rounded-md border px-2 text-sm"
                  value={slotOf(label)}
                  onChange={(e) => choose("slots", label, e.target.value)}
                >
                  {data.meals.map((m, j) => (
                    <option key={m.id} value={m.id}>
                      {slotNames[j]}
                    </option>
                  ))}
                </select>
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      {products.length > 0 && (
        <ProductList
          rows={productRows}
          onLink={(p, food) => choose("picks", p.key, food)}
          onSearch={(product) => setPicking({ product, estimate: null })}
          onCreate={(product, estimate) => setPicking({ product, estimate })}
          onUnitGrams={(p, value) => choose("unitGrams", p.key, value)}
        />
      )}

      <MealList rows={mealRows} onToggle={(key, on) => choose("toggled", key, on)} />

      {syncStatus === "signed_out" ? (
        <p className="text-sm">
          {t.rich("signIn", {
            link: (chunks) => (
              <Link href="/profile" className="underline underline-offset-4">
                {chunks}
              </Link>
            ),
          })}
        </p>
      ) : (
        !ready && <p className="text-muted-foreground text-sm">{t("waitSync")}</p>
      )}
      <Button
        type="button"
        size="lg"
        className="w-full"
        disabled={!ready || selected.length === 0 || data.meals.length === 0}
        onClick={add}
      >
        {t("add", { count: selected.length })}
      </Button>

      <FoodPicker
        request={picking}
        onClose={() => setPicking(null)}
        onPick={(product, food) => choose("picks", product.key, food)}
      />
    </div>
  );
}
