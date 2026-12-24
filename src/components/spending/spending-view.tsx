"use client";

import { useMemo, useState } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { SectionHeader } from "@/components/layout/section-header";
import { usePrice } from "@/components/pantry/use-price";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { useFoodIndex, type FoodIndex } from "@/lib/foods/all-foods";
import {
  addMonths,
  monthOf,
  priceList,
  proteinPrices,
  servingCost,
  spendingByMonth,
  type MonthSpending,
} from "@/lib/pantry/cost";
import type { AppData } from "@/lib/store/data";
import { useAppData } from "@/lib/store/store";

const SHOWN = 8;

export function SpendingView() {
  const t = useTranslations("expenses");
  const td = useTranslations("diary");
  const data = useAppData();
  const foods = useFoodIndex(data);
  if (!data) return <p className="text-muted-foreground py-8 text-center text-sm">{td("loading")}</p>;
  return (
    <section className="space-y-4">
      <SectionHeader title={t("title")} />
      <Months data={data} foods={foods} />
      <Servings data={data} foods={foods} />
      <Protein data={data} foods={foods} />
    </section>
  );
}

type Props = { data: AppData; foods: FoodIndex };

const NOTHING: MonthSpending = { cents: 0, items: [], unpriced: 0 };

function Months({ data, foods }: Props) {
  const t = useTranslations("expenses");
  const format = useFormatter();
  const price = usePrice();
  const [current] = useState(() => monthOf(new Date()));
  const [month, setMonth] = useState(current);
  const months = useMemo(() => spendingByMonth(data, foods), [data, foods]);

  const first = [...months.keys()].reduce((a, b) => (a < b ? a : b), current);
  const { cents, items, unpriced } = months.get(month) ?? NOTHING;
  const before = months.get(addMonths(month, -1));
  const name = (key: string, year = false) => {
    const [y, m] = key.split("-").map(Number);
    return format.dateTime(new Date(y, m - 1, 1), { month: "long", ...(year && { year: "numeric" }) });
  };

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between">
          <Button
            variant="ghost"
            size="icon"
            aria-label={t("prevMonth")}
            disabled={month <= first}
            onClick={() => setMonth(addMonths(month, -1))}
          >
            <ChevronLeft />
          </Button>
          <CardTitle className="first-letter:uppercase">{name(month, true)}</CardTitle>
          <Button
            variant="ghost"
            size="icon"
            aria-label={t("nextMonth")}
            disabled={month >= current}
            onClick={() => setMonth(addMonths(month, 1))}
          >
            <ChevronRight />
          </Button>
        </div>
      </CardHeader>
      <CardContent className="space-y-3 text-sm">
        {items.length === 0 ? (
          <p>{t("empty")}</p>
        ) : (
          <>
            <div>
              <p className="text-3xl font-semibold tabular-nums">{price(cents)}</p>
              {before && before.cents > 0 && (
                <p className="text-muted-foreground text-xs">
                  {t("before", { month: name(addMonths(month, -1)), price: price(before.cents) })}
                </p>
              )}
            </div>
            <h3 className="font-medium">{t("top")}</h3>
            <ShortList
              items={items.map((i) => (
                <li key={i.itemId} className="space-y-1">
                  <div className="flex justify-between gap-3">
                    <span className="min-w-0 break-words">{i.food?.name ?? t("unknownFood")}</span>
                    <span className="shrink-0 tabular-nums">{price(i.cents)}</span>
                  </div>
                  <Progress
                    className="h-1"
                    value={cents > 0 ? (i.cents / cents) * 100 : 0}
                    aria-label={i.food?.name ?? t("unknownFood")}
                  />
                </li>
              ))}
            />
          </>
        )}
        {unpriced > 0 && <p className="text-muted-foreground text-xs">{t("unpriced", { count: unpriced })}</p>}
      </CardContent>
    </Card>
  );
}

function Servings({ data, foods }: Props) {
  const t = useTranslations("expenses");
  const price = usePrice();
  const { recipes } = data;
  const dishes = useMemo(() => {
    const prices = priceList(data, foods);
    return recipes
      .flatMap((recipe) => {
        const cost = servingCost(recipe, prices, foods);
        return cost ? [{ recipe, cost }] : [];
      })
      .sort((a, b) => a.cost.cents - b.cost.cents);
  }, [data, recipes, foods]);

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("servings")}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3 text-sm">
        {dishes.length === 0 ? (
          <p>{t(recipes.length === 0 ? "noRecipes" : "noServings")}</p>
        ) : (
          <ShortList
            items={dishes.map(({ recipe, cost }) => (
              <li key={recipe.id}>
                <div className="flex justify-between gap-3">
                  <span className="min-w-0 break-words">{recipe.name}</span>
                  <span className="shrink-0 tabular-nums">
                    {cost.unpriced.length > 0 ? t("from", { price: price(cost.cents) }) : price(cost.cents)}
                  </span>
                </div>
                {cost.unpriced.length > 0 && (
                  <p className="text-muted-foreground text-xs">{t("without", { foods: cost.unpriced.join(", ") })}</p>
                )}
              </li>
            ))}
          />
        )}
      </CardContent>
    </Card>
  );
}

function Protein({ data, foods }: Props) {
  const t = useTranslations("expenses");
  const tf = useTranslations("food");
  const price = usePrice();
  const format = useFormatter();
  const list = useMemo(() => proteinPrices(data, foods), [data, foods]);
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("protein")}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3 text-sm">
        <p className="text-muted-foreground text-xs">{t("proteinHint")}</p>
        {list.length === 0 ? (
          <p>{t("noProtein")}</p>
        ) : (
          <ShortList
            items={list.map(({ food, centsPerKg, centsPer100Protein }) => (
              <li key={food.id}>
                <div className="flex justify-between gap-3">
                  <span className="min-w-0 break-words">
                    {food.name}
                    {food.state && <span className="text-muted-foreground"> · {tf(`stateWeight.${food.state}`)}</span>}
                  </span>
                  <span className="shrink-0 tabular-nums">{price(centsPer100Protein)}</span>
                </div>
                <p className="text-muted-foreground text-xs tabular-nums">
                  {t("proteinFood", {
                    price: price(centsPerKg),
                    protein: format.number(food.protein, { maximumFractionDigits: 1 }),
                  })}
                </p>
              </li>
            ))}
          />
        )}
      </CardContent>
    </Card>
  );
}

/** The first lines, the rest on request. */
function ShortList({ items }: { items: React.ReactNode[] }) {
  const t = useTranslations("expenses");
  const [all, setAll] = useState(false);
  return (
    <>
      <ul className="space-y-2">{all ? items : items.slice(0, SHOWN)}</ul>
      {!all && items.length > SHOWN && (
        <Button variant="outline" size="sm" onClick={() => setAll(true)}>
          {t("showAll", { count: items.length })}
        </Button>
      )}
    </>
  );
}
