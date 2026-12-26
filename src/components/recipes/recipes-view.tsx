"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { CalendarPlus, CookingPot, Link2, Plus, Send } from "lucide-react";
import { useMacroLine } from "@/components/diary/macro-line";
import { Loading } from "@/components/layout/loading";
import { CookDialog } from "@/components/pantry/cook-dialog";
import { ServingsLeft } from "@/components/pantry/servings-left";
import { usePrice } from "@/components/pantry/use-price";
import { LINK_DRAFT, LinkImport } from "@/components/recipes/link-import";
import { RecipeEditor, type RecipeFields } from "@/components/recipes/recipe-editor";
import { RecipePlanDialog } from "@/components/recipes/recipe-plan-dialog";
import { SyncStatus } from "@/components/sync/sync-status";
import { useOffering } from "@/components/talk/use-offering";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { listDrafts, loadDraft, RECIPE_DRAFT, removeDraft, saveDraft } from "@/lib/drafts";
import { useFoodIndex } from "@/lib/foods/all-foods";
import { newId } from "@/lib/ids";
import { priceList, servingCost } from "@/lib/pantry/cost";
import { cookedItem } from "@/lib/pantry/stock";
import { recipePortion } from "@/lib/planner/portion";
import { recipeFacts } from "@/lib/recipes/calc";
import type { RecipeInput } from "@/lib/recipes/types";
import { canExtend, type AppData } from "@/lib/store/data";
import { useAppData } from "@/lib/store/store";
import { offerPortion } from "@/lib/talk/offer";

/** The draft whose editor is open, so that the tab opens where it was left. */
const OPEN_KEY = "recipes/open";

export function RecipesView() {
  const data = useAppData();
  if (!data) return <Loading />;
  // Another account has other drafts.
  return <Recipes key={data.ownerId} data={data} />;
}

function Recipes({ data }: { data: AppData }) {
  const t = useTranslations("recipes");
  const tl = useTranslations("recipeLink");
  const tc = useTranslations("cooking");
  const tr = useTranslations("restDay");
  const tdr = useTranslations("drafts");
  const price = usePrice();
  const td = useTranslations("diary");
  const line = useMacroLine();
  const to = useTranslations("talk");
  const foods = useFoodIndex(data);
  const { offer, dialog: offerDialog } = useOffering();
  /** The key of the draft being edited. null = the list. */
  const [editing, setEditing] = useState(() => {
    const open = loadDraft<string>(OPEN_KEY);
    return open && loadDraft(open) ? open : null;
  });
  const [importing, setImporting] = useState(() => !editing && loadDraft(LINK_DRAFT) !== null);
  /** Read from a link, not saved yet. */
  const [start, setStart] = useState<RecipeInput | null>(null);
  /** Recipe that was cooked. */
  const [cooking, setCooking] = useState<string | null>(null);
  /** Recipe that goes into the plan. */
  const [planning, setPlanning] = useState<string | null>(null);

  function openEditor(key: string, from: RecipeInput | null = null) {
    saveDraft(OPEN_KEY, key);
    setStart(from);
    setEditing(key);
  }
  const openNew = (from: RecipeInput | null = null) => openEditor(`${RECIPE_DRAFT}new-${newId()}`, from);

  if (importing) {
    return (
      <LinkImport
        data={data}
        onClose={() => setImporting(false)}
        onReady={(recipe) => {
          setImporting(false);
          openNew(recipe);
        }}
      />
    );
  }

  if (editing) {
    return (
      <RecipeEditor
        key={editing}
        draftKey={editing}
        recipe={data.recipes.find((r) => RECIPE_DRAFT + r.id === editing) ?? null}
        start={start}
        foods={foods}
        onClose={() => {
          removeDraft(OPEN_KEY);
          setEditing(null);
          setStart(null);
        }}
      />
    );
  }

  const prices = priceList(data, foods);
  const planned = data.recipes.find((r) => r.id === planning);
  const recipes = [...data.recipes].sort((a, b) => a.name.localeCompare(b.name));
  const drafts = listDrafts<RecipeFields>(RECIPE_DRAFT);
  const changed = new Set(drafts.map((d) => d.key));
  const unsaved = drafts.filter((d) => !recipes.some((r) => RECIPE_DRAFT + r.id === d.key));
  return (
    <section className="space-y-4">
      <header className="flex items-center justify-between gap-2">
        <h1 className="text-2xl font-bold">{t("title")}</h1>
        <Button size="sm" onClick={() => openNew()}>
          <Plus />
          {t("new")}
        </Button>
      </header>
      <Button variant="outline" className="w-full" onClick={() => setImporting(true)}>
        <Link2 />
        {tl("open")}
      </Button>

      {unsaved.length > 0 && (
        <Card className="gap-0 divide-y px-4 py-0">
          {unsaved.map(({ key, value }) => (
            <button
              key={key}
              type="button"
              className="grid w-full gap-1 py-3 text-left hover:opacity-80"
              onClick={() => openEditor(key)}
            >
              <span className="line-clamp-2 font-semibold break-words">{value.name.trim() || tdr("unnamed")}</span>
              <span className="text-muted-foreground text-sm">{tdr("recipe", { count: value.lines.length })}</span>
            </button>
          ))}
        </Card>
      )}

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
                    onClick={() => openEditor(RECIPE_DRAFT + recipe.id)}
                  >
                    <span className="flex items-baseline justify-between gap-3">
                      <span className="line-clamp-2 min-w-0 font-semibold break-words">{recipe.name}</span>
                      <span className="shrink-0 tabular-nums">
                        <span className="font-semibold">{Math.round(facts.perServing.kcal)}</span>{" "}
                        <span className="text-muted-foreground text-xs">{td("kcal")}</span>
                      </span>
                    </span>
                    <span className="text-sm tabular-nums">
                      {t("portion", { grams: Math.round(facts.servingGrams) })} ·{" "}
                      {td("macros", {
                        protein: Math.round(facts.perServing.protein),
                        fat: Math.round(facts.perServing.fat),
                        carbs: Math.round(facts.perServing.carbs),
                      })}
                    </span>
                    <span className="text-muted-foreground text-xs tabular-nums">
                      {t("per100")}: {line(facts.per100)}
                    </span>
                    {changed.has(RECIPE_DRAFT + recipe.id) && (
                      <span className="text-primary text-xs">{tdr("changes")}</span>
                    )}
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
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-muted-foreground mr-auto text-sm">
                      {!ready && t("servingsCount", { n: recipe.servings })}
                      {ready && readyFood && (
                        <>
                          {tc("inStock")}: <ServingsLeft item={ready} food={readyFood} />
                        </>
                      )}
                    </span>
                    {canExtend(data) && facts.missing === 0 && facts.grams > 0 && (
                      <Button variant="outline" size="sm" onClick={() => setPlanning(recipe.id)}>
                        <CalendarPlus />
                        {tr("recipeOpen")}
                      </Button>
                    )}
                    <Button variant="outline" size="sm" onClick={() => setCooking(recipe.id)}>
                      <CookingPot />
                      {tc("open")}
                    </Button>
                    {offer && facts.missing === 0 && facts.grams > 0 && (
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() =>
                          offer(offerPortion(recipePortion(recipe, facts.per100, facts.servingGrams), foods, data))
                        }
                      >
                        <Send />
                        {to("offer")}
                      </Button>
                    )}
                  </div>
                </Card>
              </li>
            );
          })}
        </ul>
      )}
      {offerDialog}
      {planned && <RecipePlanDialog recipe={planned} data={data} foods={foods} onClose={() => setPlanning(null)} />}
      {cooking && <CookDialog open onClose={() => setCooking(null)} recipeId={cooking} data={data} foods={foods} />}
      <SyncStatus className="text-center" />
    </section>
  );
}
