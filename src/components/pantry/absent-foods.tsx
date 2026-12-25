"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { ChevronDown } from "lucide-react";
import { HomeChecklist } from "@/components/pantry/home-checklist";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { RowMenu } from "@/components/ui/row-menu";
import { addDays } from "@/lib/dates";
import type { FoodIndex } from "@/lib/foods/all-foods";
import type { Food } from "@/lib/foods/types";
import { pantryActions } from "@/lib/pantry/actions";
import { absentFoods, homeGuess } from "@/lib/pantry/at-home";
import { shoppingActions } from "@/lib/shopping/actions";
import type { AppData } from "@/lib/store/data";
import { cn } from "@/lib/utils";

const DIARY_DAYS = 30;

/** Foods from recipes and the diary that are not in the stock. Folded, so that they do not hide what is at home. */
export function AbsentFoods({ data, foods, today }: { data: AppData; foods: FoodIndex; today: string }) {
  const t = useTranslations("home");
  const tf = useTranslations("food");
  const td = useTranslations("diary");
  const [open, setOpen] = useState(false);
  /** Foods the question is about, null = closed. */
  const [asking, setAsking] = useState<Food[] | null>(null);

  const absent = absentFoods(data, foods, addDays(today, -DIARY_DAYS));
  const toBuy = new Set(data.shopping.filter((s) => !s.done).map((s) => s.foodId));

  return (
    <>
      {absent.length > 0 && (
        <section className="space-y-2">
          <h2>
            <button
              type="button"
              className="text-muted-foreground flex min-h-10 w-full items-center gap-2 px-1 text-left text-sm font-medium"
              aria-expanded={open}
              onClick={() => setOpen(!open)}
            >
              <span className="flex-1">{t("absent", { count: absent.length })}</span>
              <ChevronDown className={cn("size-4 transition-transform", open && "rotate-180")} />
            </button>
          </h2>
          {open && (
            <>
              <p className="text-muted-foreground px-1 text-xs">{t("absentHint")}</p>
              {absent.length > 1 && (
                <Button variant="outline" className="w-full" onClick={() => setAsking(absent)}>
                  {t("mark")}
                </Button>
              )}
              <Card className="gap-0 overflow-hidden py-0">
                <ul className="divide-y px-4">
                  {absent.map((food) => {
                    const about = [food.state && tf(`stateWeight.${food.state}`), food.brand]
                      .filter(Boolean)
                      .join(" · ");
                    return (
                      <li key={food.id} className="py-1">
                        <RowMenu
                          items={
                            <>
                              <DropdownMenuItem onSelect={() => setAsking([food])}>{t("have")}</DropdownMenuItem>
                              {!toBuy.has(food.id) && (
                                <DropdownMenuItem onSelect={() => shoppingActions.addFood(food.id, food.packageGrams)}>
                                  {t("toShopping")}
                                </DropdownMenuItem>
                              )}
                              <DropdownMenuItem onSelect={() => pantryActions.hide(food, foods)}>
                                {t("hide")}
                              </DropdownMenuItem>
                            </>
                          }
                        >
                          <span className="min-w-0 flex-1">
                            <span className="line-clamp-2 break-words">{food.name}</span>
                            {about && <span className="text-muted-foreground block truncate text-xs">{about}</span>}
                          </span>
                          {toBuy.has(food.id) && (
                            <span className="text-muted-foreground shrink-0 text-xs">{t("listed")}</span>
                          )}
                        </RowMenu>
                      </li>
                    );
                  })}
                </ul>
              </Card>
            </>
          )}
        </section>
      )}

      <Dialog open={asking !== null} onOpenChange={(o) => !o && setAsking(null)}>
        <DialogContent
          closeLabel={td("close")}
          onOpenAutoFocus={(e) => e.preventDefault()}
        >
          <DialogHeader>
            <DialogTitle className="pr-6 leading-tight">{t(asking?.length === 1 ? "have" : "mark")}</DialogTitle>
            <DialogDescription>{t("markHint")}</DialogDescription>
          </DialogHeader>
          {asking && (
            <HomeChecklist
              rows={asking.map((food) => ({ food, grams: homeGuess(food, null) }))}
              initial={asking.length === 1}
              foods={foods}
              backLabel={t("cancel")}
              onBack={() => setAsking(null)}
              submitLabel={t("save")}
              onDone={() => setAsking(null)}
            />
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
