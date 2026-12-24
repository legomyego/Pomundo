"use client";

import { useFormatter, useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { fromDateKey } from "@/lib/dates";
import type { Food } from "@/lib/foods/types";
import type { Macros } from "@/lib/nutrition";
import type { Product } from "@/lib/sheet-import/plan";

export type ProductRow = {
  product: Product;
  food: Food | null;
  guess: Food | null;
  estimate: { date: string; per100: Macros } | null;
  /** As typed. Only for pieces and spoons. */
  unitGrams: string;
};

type Props = {
  rows: ProductRow[];
  onLink: (product: Product, food: Food | null) => void;
  onSearch: (product: Product) => void;
  onCreate: (product: Product, estimate: Macros) => void;
  onUnitGrams: (product: Product, value: string) => void;
};

export function ProductList({ rows, ...actions }: Props) {
  const t = useTranslations("import");
  const unlinked = rows.filter((r) => !r.food);
  const linked = rows.filter((r) => r.food);

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("products")}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4 text-sm">
        <p className="text-muted-foreground">{t("productsHint")}</p>
        {unlinked.length > 0 ? (
          <section>
            <h2 className="font-medium">{t("unlinked", { count: unlinked.length })}</h2>
            <ul className="divide-y">
              {unlinked.map((row) => (
                <Row key={row.product.key} row={row} {...actions} />
              ))}
            </ul>
          </section>
        ) : (
          <p>{t("allLinked")}</p>
        )}
        {linked.length > 0 && (
          <details>
            <summary className="cursor-pointer font-medium">{t("linked", { count: linked.length })}</summary>
            <ul className="divide-y">
              {linked.map((row) => (
                <Row key={row.product.key} row={row} {...actions} />
              ))}
            </ul>
          </details>
        )}
      </CardContent>
    </Card>
  );
}

function Row({ row, onLink, onSearch, onCreate, onUnitGrams }: { row: ProductRow } & Omit<Props, "rows">) {
  const t = useTranslations("import");
  const td = useTranslations("diary");
  const tf = useTranslations("food");
  const format = useFormatter();
  const { product, food, guess, estimate, unitGrams } = row;
  const n = (v: number) => format.number(v, { maximumFractionDigits: 0 });
  const total = (m: Macros) =>
    td("mealTotal", { kcal: n(m.kcal), protein: n(m.protein), fat: n(m.fat), carbs: n(m.carbs) });
  const foodName = (f: Food) => (f.state ? `${f.name} (${tf(`stateWeight.${f.state}`)})` : f.name);
  const inputId = `unit-${product.key}`;

  return (
    <li className="space-y-2 py-3">
      <div>
        <p className="font-medium break-words">
          {product.name}
          {product.state && ` (${tf(`stateWeight.${product.state}`)})`}
          <span className="text-muted-foreground font-normal"> · {t("inMeals", { count: product.mealCount })}</span>
        </p>
        {food && (
          <p className="break-words">
            {foodName(food)}
            <span className="text-muted-foreground"> · {total(food)}</span>
          </p>
        )}
        {!food && guess && (
          <p className="text-muted-foreground break-words">{t("maybe", { food: `${foodName(guess)}, ${total(guess)}` })}</p>
        )}
        {!food && estimate && (
          <p className="text-muted-foreground break-words">
            {t("estimate", {
              date: format.dateTime(fromDateKey(estimate.date), { day: "numeric", month: "long" }),
              total: total(estimate.per100),
            })}
          </p>
        )}
      </div>
      {product.unit !== "g" && (
        <div className="flex items-center gap-2">
          <Label htmlFor={inputId}>{t(`gramsPer.${product.unit}`)}</Label>
          <Input
            id={inputId}
            inputMode="decimal"
            autoComplete="off"
            className="h-8 w-20"
            value={unitGrams}
            onChange={(e) => onUnitGrams(product, e.target.value)}
          />
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        {food ? (
          <>
            <Button type="button" variant="outline" size="sm" onClick={() => onSearch(product)}>
              {t("change")}
            </Button>
            <Button type="button" variant="ghost" size="sm" onClick={() => onLink(product, null)}>
              {t("unlink")}
            </Button>
          </>
        ) : (
          <>
            {guess && (
              <Button type="button" size="sm" onClick={() => onLink(product, guess)}>
                {t("yes")}
              </Button>
            )}
            {estimate && (
              <Button
                type="button"
                variant={guess ? "outline" : "default"}
                size="sm"
                onClick={() => onCreate(product, estimate.per100)}
              >
                {t("createEstimated")}
              </Button>
            )}
            <Button type="button" variant="outline" size="sm" onClick={() => onSearch(product)}>
              {t("choose")}
            </Button>
          </>
        )}
      </div>
    </li>
  );
}
