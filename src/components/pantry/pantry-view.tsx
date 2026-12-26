"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { CookingPot, Plus, ScanBarcode } from "lucide-react";
import { Loading } from "@/components/layout/loading";
import { ExpiryNote } from "@/components/pantry/best-before";
import { AbsentFoods } from "@/components/pantry/absent-foods";
import { CookDialog } from "@/components/pantry/cook-dialog";
import { GramsLeft } from "@/components/pantry/grams-left";
import { ItemDialog } from "@/components/pantry/item-dialog";
import { PlannedDishes } from "@/components/pantry/planned-dishes";
import { PurchaseForm } from "@/components/pantry/purchase-form";
import { ServingsLeft } from "@/components/pantry/servings-left";
import { FoodDialog, type FoodDialogStart } from "@/components/search/search-dialog";
import { SyncStatus } from "@/components/sync/sync-status";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { NativeSelect } from "@/components/ui/select";
import { useFoodIndex } from "@/lib/foods/all-foods";
import { isDish } from "@/lib/foods/kinds";
import { daysToExpiry, isDue, SOON_DAYS } from "@/lib/pantry/expiry";
import { reservedGrams } from "@/lib/pantry/reserve";
import { PANTRY_SORTS, pantrySort, type PantrySort } from "@/lib/pantry/sort";
import { isLow, isRemoved, isUnknownAmount, shareLeft } from "@/lib/pantry/stock";
import type { PantryItem } from "@/lib/pantry/types";
import { useAppData } from "@/lib/store/store";
import { useToday } from "@/lib/use-today";
import { cn } from "@/lib/utils";

export function PantryView() {
  const today = useToday();
  const t = useTranslations("pantry");
  const tc = useTranslations("cooking");
  const tf = useTranslations("food");
  const data = useAppData();
  const foods = useFoodIndex(data);
  const sort = pantrySort.use();
  const [adding, setAdding] = useState<FoodDialogStart | null>(null);
  const [cooking, setCooking] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);

  if (!data) return <Loading />;

  const name = (foodId: string) => foods.get(foodId)?.name ?? t("unknownFood");
  /** What has to be eaten soon comes first, the most urgent on top. */
  const urgency = (item: PantryItem) => {
    const days = daysToExpiry(item, today);
    return days !== null && days <= SOON_DAYS ? days : SOON_DAYS + 1;
  };
  const stock = data.pantry.filter((i) => !isRemoved(i));
  /** Foods whose package is not known come after all the others. */
  const share = (item: PantryItem) => shareLeft(item) ?? 2;
  const byName = (a: PantryItem, b: PantryItem) => name(a.foodId).localeCompare(name(b.foodId));
  const orders: Record<PantrySort, (a: PantryItem, b: PantryItem) => number> = {
    urgent: (a, b) => urgency(a) - urgency(b) || Number(isLow(b)) - Number(isLow(a)) || byName(a, b),
    left: (a, b) => share(a) - share(b) || byName(a, b),
    name: byName,
  };
  const items = stock.sort(orders[sort]);
  // Whatever the order, what has to be eaten or thrown away today stays on top.
  const due = items.filter((i) => isDue(i, today)).sort(orders.urgent);
  const rest = items.filter((i) => !isDue(i, today));
  const isCooked = (item: PantryItem) => isDish(foods.get(item.foodId) ?? {});
  const cooked = rest.filter(isCooked);
  const bought = rest.filter((i) => !isCooked(i));
  const needsAttention = (item: PantryItem) => urgency(item) <= SOON_DAYS || isLow(item);
  const groups = [
    { title: t("due"), items: due },
    ...(sort === "urgent"
      ? [
          { title: tc("ready"), items: cooked },
          { title: t("attention"), items: bought.filter(needsAttention) },
          { title: t("atHome"), items: bought.filter((i) => !needsAttention(i)) },
        ]
      : [{ title: t("atHome"), items: rest }]),
  ];
  const open = data.pantry.find((i) => i.id === openId) ?? null;

  const row = (item: PantryItem) => {
    const food = foods.get(item.foodId);
    const low = isLow(item);
    const left = shareLeft(item);
    const about = [food?.state && tf(`stateWeight.${food.state}`), food?.brand].filter(Boolean).join(" · ");
    const reserved = reservedGrams(item.id, data.reservations);
    return (
      <li key={item.id}>
        <button
          type="button"
          className="hover:bg-accent grid w-full gap-1 px-4 py-3 text-left"
          onClick={() => setOpenId(item.id)}
        >
          <span className="flex items-baseline justify-between gap-3">
            <span className="line-clamp-2 min-w-0 font-medium break-words">{name(item.foodId)}</span>
            <span className="shrink-0 text-sm tabular-nums">
              {food && isDish(food) ? (
                <ServingsLeft item={item} food={food} />
              ) : food?.pieceGrams && !isUnknownAmount(item) ? (
                t("leftPieces", {
                  grams: item.gramsLeft,
                  n: Math.round((item.gramsLeft / food.pieceGrams) * 10) / 10,
                })
              ) : (
                <GramsLeft item={item} />
              )}
            </span>
          </span>
          {reserved > 0 && (
            <span className="text-muted-foreground text-xs">{t("reserved", { grams: Math.round(reserved) })}</span>
          )}
          <ExpiryNote item={item} today={today} />
          {(about || low) && (
            <span className="flex justify-between gap-3 text-xs">
              <span className="text-muted-foreground min-w-0 truncate">{about}</span>
              {low && (
                <span className="text-destructive font-medium">{t(item.gramsLeft === 0 ? "outOfStock" : "low")}</span>
              )}
            </span>
          )}
          {left === null ? (
            <>
              <span className="text-muted-foreground text-xs">
                {t(isUnknownAmount(item) ? "unknownLeft" : "noPackage")}
              </span>
              <span className="bg-muted-foreground/30 mt-1 h-1.5 rounded-full" />
            </>
          ) : (
            <Progress
              value={left * 100}
              aria-label={name(item.foodId)}
              className={cn("mt-1 h-1.5", low && "[&>*]:bg-destructive bg-destructive/20")}
            />
          )}
        </button>
      </li>
    );
  };

  return (
    <section className="space-y-4">
      <header className="flex items-center gap-2">
        <h1 className="flex-1 text-2xl font-bold">{t("title")}</h1>
        <Button variant="outline" size="icon" aria-label={t("scan")} onClick={() => setAdding("scan")}>
          <ScanBarcode className="size-5" />
        </Button>
        <Button onClick={() => setAdding("search")}>
          <Plus />
          {t("add")}
        </Button>
      </header>

      {items.length === 0 ? (
        <p className="text-muted-foreground text-sm">{t("empty")}</p>
      ) : (
        <>
          {items.length > 1 && (
            <NativeSelect
              aria-label={t("sort")}
              value={sort}
              onChange={(e) => pantrySort.set(e.target.value as PantrySort)}
            >
              {PANTRY_SORTS.map((s) => (
                <option key={s} value={s}>
                  {t(`sorts.${s}`)}
                </option>
              ))}
            </NativeSelect>
          )}
          {groups.map(
            (group) =>
              group.items.length > 0 && (
                <section key={group.title} className="space-y-2">
                  <h2 className="text-muted-foreground px-1 text-sm font-medium">{group.title}</h2>
                  <Card className="gap-0 overflow-hidden py-0">
                    <ul className="divide-y">{group.items.map(row)}</ul>
                  </Card>
                </section>
              ),
          )}
        </>
      )}
      <AbsentFoods data={data} foods={foods} today={today} />
      {data.recipes.length > 0 && (
        <Button variant="outline" className="w-full" onClick={() => setCooking(true)}>
          <CookingPot />
          {tc("open")}
        </Button>
      )}
      <PlannedDishes data={data} foods={foods} />
      <SyncStatus className="text-center" />

      <FoodDialog
        start={adding}
        onClose={() => setAdding(null)}
        title={t("addTitle")}
        amount={({ food, resolve, onBack, backLabel }) => (
          <PurchaseForm
            food={food}
            resolve={resolve}
            packageGrams={
              ("id" in food && data.pantry.find((i) => i.foodId === food.id)?.packageGrams) || food.packageGrams
            }
            onBack={onBack}
            backLabel={backLabel}
            onDone={() => setAdding(null)}
          />
        )}
      />

      {data.recipes.length > 0 && (
        <CookDialog open={cooking} onClose={() => setCooking(false)} recipeId={null} data={data} foods={foods} />
      )}

      <ItemDialog item={open} food={open ? (foods.get(open.foodId) ?? null) : null} onClose={() => setOpenId(null)} />
    </section>
  );
}
