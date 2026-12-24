"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Check, Plus } from "lucide-react";
import { useMealName } from "@/components/diary/meal-name";
import { useMacroLine } from "@/components/diary/macro-line";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useFoodIndex } from "@/lib/foods/all-foods";
import { sumMacros } from "@/lib/nutrition";
import { recipeActions } from "@/lib/recipes/actions";
import { databaseMealName } from "@/lib/store/import";
import type { AppData } from "@/lib/store/data";
import { change } from "@/lib/store/store";
import { eatPlanned } from "@/lib/trainer/actions";

type Props = { data: AppData; date: string };

/** What the trainer planned for the day. */
export function PlanCard({ data, date }: Props) {
  const t = useTranslations("plan");
  const line = useMacroLine();
  const mealName = useMealName();
  const foods = useFoodIndex(data);
  const [copied, setCopied] = useState<string[]>([]);
  const items = data.plan.filter((i) => i.date === date);
  if (items.length === 0) return null;
  const left = items.filter((i) => !i.eaten);

  // In the order of the user's meals; the ones with other names go last.
  const order = data.meals.map((m) => databaseMealName(m).toLowerCase());
  const rank = (meal: string) => order.indexOf(meal.toLowerCase()) + 1 || order.length + 1;
  const meals = [...new Set(items.map((i) => i.meal))].sort((a, b) => rank(a) - rank(b));

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("title")}</CardTitle>
        {left.length > 1 && (
          <Button variant="outline" size="sm" onClick={() => eatPlanned(left, foods)}>
            {t("all")}
          </Button>
        )}
      </CardHeader>
      <CardContent className="space-y-3 text-sm">
        <p className="text-muted-foreground tabular-nums">{line(sumMacros(items))}</p>
        {meals.map((meal) => (
          <section key={meal}>
            <h3 className="font-medium">{mealName({ name: meal, key: null })}</h3>
            <ul className="divide-y">
              {items
                .filter((i) => i.meal === meal)
                .map((item) => {
                  const recipe = data.planRecipes.find((r) => r.id === item.recipeId);
                  return (
                    <li key={item.id} className="flex items-start justify-between gap-2 py-1.5">
                      <div className="min-w-0">
                        <p className="break-words">{item.name}</p>
                        <p className="text-muted-foreground text-xs tabular-nums">
                          {item.grams !== null && `${t("grams", { grams: item.grams })} · `}
                          {line(item)}
                        </p>
                        {recipe && (
                          <details className="text-xs">
                            <summary className="text-primary cursor-pointer">{t("recipe")}</summary>
                            <ul>
                              {recipe.items.map((i) => (
                                <li key={i.foodId}>
                                  {foods.get(i.foodId)?.name ?? t("unknownFood")}, {t("grams", { grams: i.grams })}
                                </li>
                              ))}
                            </ul>
                            {recipe.notes && <p className="whitespace-pre-line">{recipe.notes}</p>}
                            <Button
                              variant="link"
                              size="sm"
                              className="h-7 px-0 text-xs"
                              disabled={copied.includes(recipe.id)}
                              onClick={() => {
                                recipeActions.save(recipe, null);
                                setCopied((ids) => [...ids, recipe.id]);
                              }}
                            >
                              {copied.includes(recipe.id) ? t("copied") : t("copy")}
                            </Button>
                          </details>
                        )}
                      </div>
                      {item.eaten ? (
                        <Button
                          variant="ghost"
                          size="sm"
                          className="text-primary"
                          title={t("unmark")}
                          aria-label={t("unmarkItem", { name: item.name })}
                          onClick={() => change({ kind: "planItem", op: "put", value: { id: item.id, eaten: false } })}
                        >
                          <Check />
                          {t("eaten")}
                        </Button>
                      ) : (
                        <Button
                          variant="ghost"
                          size="sm"
                          aria-label={t("eatItem", { name: item.name })}
                          onClick={() => eatPlanned([item], foods)}
                        >
                          <Plus />
                          {t("eat")}
                        </Button>
                      )}
                    </li>
                  );
                })}
            </ul>
          </section>
        ))}
      </CardContent>
    </Card>
  );
}
