"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { BellOff, Circle, CircleCheck, House, MoreVertical, Search, Trash2 } from "lucide-react";
import { PurchaseForm } from "@/components/pantry/purchase-form";
import { usePrice } from "@/components/pantry/use-price";
import { AmountStep } from "@/components/scanner/amount-step";
import { FoodDialog, type FoodDialogStart } from "@/components/search/search-dialog";
import { SyncStatus } from "@/components/sync/sync-status";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { useFoodIndex } from "@/lib/foods/all-foods";
import { pantryActions } from "@/lib/pantry/actions";
import { shoppingActions } from "@/lib/shopping/actions";
import type { ShoppingLine } from "@/lib/shopping/list";
import { setNotBuying } from "@/lib/shopping/not-buying";
import { useShopping } from "@/lib/shopping/use-shopping";
import { useAppData } from "@/lib/store/store";

export function ShoppingView() {
  const t = useTranslations("shopping");
  const td = useTranslations("diary");
  const price = usePrice();
  const data = useAppData();
  const foods = useFoodIndex(data);
  const { lines, skipped } = useShopping(data);
  const [text, setText] = useState("");
  const [picking, setPicking] = useState<FoodDialogStart | null>(null);
  const [buying, setBuying] = useState<ShoppingLine | null>(null);

  if (!data) return <p className="text-muted-foreground py-8 text-center text-sm">{td("loading")}</p>;

  const name = (line: { foodId: string | null; text: string | null }) =>
    (line.foodId && foods.get(line.foodId)?.name) || line.text || t("title");
  const done = data.shopping.filter((s) => s.done);
  const priced = lines.filter((l) => l.costCents !== null);
  const buyingFood = buying?.foodId ? foods.get(buying.foodId) : undefined;

  function check(line: ShoppingLine) {
    // A food goes into the stock, so its amount is needed. Anything else is just ticked off.
    if (line.foodId && foods.has(line.foodId)) setBuying(line);
    else if (line.own) shoppingActions.setDone(line.own, true);
  }

  return (
    <section className="space-y-4">
      <h1 className="text-2xl font-bold">{t("title")}</h1>

      <div className="space-y-2">
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (!text.trim()) return;
            shoppingActions.addText(text.trim());
            setText("");
          }}
        >
          <Input
            aria-label={t("addText")}
            placeholder={t("addText")}
            value={text}
            onChange={(e) => setText(e.target.value)}
            autoComplete="off"
            enterKeyHint="done"
          />
          <Button type="submit">{t("add")}</Button>
        </form>
        <Button variant="outline" size="sm" onClick={() => setPicking("search")}>
          <Search />
          {t("findFood")}
        </Button>
      </div>

      {lines.length === 0 ? (
        <p className="text-muted-foreground text-sm">{t("empty")}</p>
      ) : (
        <>
          <Card className="gap-0 py-1">
            <ul className="divide-y">
              {lines.map((line) => (
                <li key={line.key} className="flex items-center gap-1 px-2 py-2">
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={t("bought", { name: name(line) })}
                    onClick={() => check(line)}
                  >
                    <Circle className="text-muted-foreground size-5" />
                  </Button>
                  <div className="min-w-0 flex-1 text-sm">
                    <p className="break-words">{name(line)}</p>
                    <p className="text-muted-foreground line-clamp-2 text-xs tabular-nums">
                      {[
                        line.grams !== null && t("grams", { grams: line.grams }),
                        line.costCents !== null && price(line.costCents),
                        !line.own &&
                          line.low &&
                          (line.stock!.gramsLeft > 0
                            ? t("runsLow", { grams: line.stock!.gramsLeft })
                            : t("outOfStock")),
                        line.dishes.length > 0 && t("forPlan", { dishes: line.dishes.join(", ") }),
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </p>
                  </div>
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button variant="ghost" size="icon" aria-label={t("actions", { name: name(line) })}>
                        <MoreVertical />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      {line.own ? (
                        <DropdownMenuItem variant="destructive" onSelect={() => shoppingActions.delete([line.own!.id])}>
                          <Trash2 />
                          {t("delete")}
                        </DropdownMenuItem>
                      ) : line.dishes.length > 0 ? (
                        <DropdownMenuItem onSelect={() => setNotBuying(line.foodId!, true)}>
                          <House />
                          {t("atHome")}
                        </DropdownMenuItem>
                      ) : (
                        <DropdownMenuItem onSelect={() => pantryActions.setThreshold(line.stock!, 0)}>
                          <BellOff />
                          {t("unwatch")}
                        </DropdownMenuItem>
                      )}
                    </DropdownMenuContent>
                  </DropdownMenu>
                </li>
              ))}
            </ul>
          </Card>
          {priced.length > 0 && (
            <div className="text-sm">
              <p className="font-medium tabular-nums">
                {t("cost", { price: price(priced.reduce((sum, l) => sum + l.costCents!, 0)) })}
              </p>
              <p className="text-muted-foreground text-xs">
                {t("costHint", { known: priced.length, total: lines.length })}
              </p>
            </div>
          )}
        </>
      )}

      {skipped.length > 0 && (
        <details className="text-sm">
          <summary className="text-muted-foreground cursor-pointer">{t("skipped", { count: skipped.length })}</summary>
          <ul className="mt-2">
            {skipped.map((id) => (
              <li key={id} className="flex items-center justify-between gap-2">
                <span className="min-w-0 break-words">{name({ foodId: id, text: null })}</span>
                <Button variant="ghost" size="sm" onClick={() => setNotBuying(id, false)}>
                  {t("buyAgain")}
                </Button>
              </li>
            ))}
          </ul>
        </details>
      )}

      {done.length > 0 && (
        <section className="space-y-1">
          <div className="flex items-center justify-between">
            <h2 className="text-muted-foreground text-sm font-medium">{t("done")}</h2>
            <Button variant="ghost" size="sm" onClick={() => shoppingActions.delete(done.map((s) => s.id))}>
              {t("clear")}
            </Button>
          </div>
          <ul>
            {done.map((item) => (
              <li key={item.id} className="text-muted-foreground flex items-center gap-2 text-sm">
                {/* What was put into the stock is corrected there. */}
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label={t("undo", { name: name(item) })}
                  onClick={() => shoppingActions.setDone(item, false)}
                >
                  <CircleCheck className="text-primary size-5" />
                </Button>
                <span className="break-words line-through">{name(item)}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
      <SyncStatus className="text-center" />

      <FoodDialog
        start={picking}
        onClose={() => setPicking(null)}
        title={t("addTitle")}
        amount={({ resolve, ...context }) => (
          <AmountStep
            {...context}
            amountLabel={t("amount")}
            submitLabel={t("addToList")}
            onSave={(grams) => {
              shoppingActions.addFood(resolve().id, grams);
              setPicking(null);
            }}
          />
        )}
      />

      <Dialog open={buying !== null} onOpenChange={(open) => !open && setBuying(null)}>
        <DialogContent closeLabel={td("close")}>
          <DialogHeader>
            <DialogTitle className="pr-6 leading-tight">
              {buying && t("boughtTitle", { name: name(buying) })}
            </DialogTitle>
            <DialogDescription className="sr-only">{t("done")}</DialogDescription>
          </DialogHeader>
          {buying && buyingFood && (
            <PurchaseForm
              food={buyingFood}
              resolve={() => buyingFood}
              packageGrams={buying.own?.grams ?? buying.stock?.packageGrams ?? buying.grams}
              neededGrams={buying.grams}
              onBack={() => setBuying(null)}
              onDone={() => {
                if (buying.own) shoppingActions.setDone(buying.own, true);
                setBuying(null);
              }}
            />
          )}
        </DialogContent>
      </Dialog>
    </section>
  );
}
