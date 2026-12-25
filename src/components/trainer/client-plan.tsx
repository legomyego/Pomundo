"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useFormatter, useTranslations } from "next-intl";
import { ChevronLeft, ChevronRight, Plus, Trash2 } from "lucide-react";
import { AddEntryDialog } from "@/components/diary/add-entry-dialog";
import { useMealName } from "@/components/diary/meal-name";
import { useMacroLine } from "@/components/diary/macro-line";
import { Problem, useSharing } from "@/components/household/invite";
import { AmountStep } from "@/components/scanner/amount-step";
import { FoodDialog } from "@/components/search/search-dialog";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { addDays, fromDateKey, toDateKey } from "@/lib/dates";
import { useFoodIndex } from "@/lib/foods/all-foods";
import { shortName } from "@/lib/household/types";
import { deviation, macrosForGrams, sumMacros } from "@/lib/nutrition";
import { recipeFacts } from "@/lib/recipes/calc";
import { useAppData } from "@/lib/store/store";
import { syncNow } from "@/lib/store/sync";
import {
  addPlanItems,
  deletePlanItem,
  loadClientDay,
  loadPeople,
  type ClientDay,
  type PlanInput,
} from "@/lib/trainer/remote";
import type { Client } from "@/lib/trainer/types";

/** The trainer writes what a client should eat on a day. */
export function ClientPlan({ clientId }: { clientId: string }) {
  const t = useTranslations("trainer");
  const [client, setClient] = useState<Client | null | undefined>(undefined);

  useEffect(() => {
    let active = true;
    loadPeople().then(
      ({ clients }) => active && setClient(clients.find((c) => c.id === clientId) ?? null),
      () => active && setClient(null),
    );
    return () => {
      active = false;
    };
  }, [clientId]);

  return (
    <section className="space-y-4">
      <Link href="/family" prefetch className="text-primary text-sm underline underline-offset-4">
        {t("back")}
      </Link>
      {client === undefined && <p className="text-muted-foreground text-sm">{t("loading")}</p>}
      {client === null && <p className="text-sm">{t("unavailable")}</p>}
      {client && <Day client={client} />}
    </section>
  );
}

function Day({ client }: { client: Client }) {
  const t = useTranslations("trainer");
  const td = useTranslations("diary");
  const tr = useTranslations("recipes");
  const ts = useTranslations("search");
  const format = useFormatter();
  const line = useMacroLine();
  const mealName = useMealName();
  const shownName = (meal: string) => mealName({ name: meal, key: null });
  const data = useAppData();
  const foods = useFoodIndex(data);
  const [date, setDate] = useState(() => toDateKey(new Date()));
  const [loaded, setLoaded] = useState<(ClientDay & { date: string }) | null>(null);
  const [adding, setAdding] = useState<string | null>(null);
  const [quick, setQuick] = useState<string | null>(null);
  const [copyTo, setCopyTo] = useState("");
  const { busy, problem, run } = useSharing();

  const reload = useCallback(async () => {
    const day = await loadClientDay(client.id, date);
    setLoaded({ ...day, date });
  }, [client.id, date]);

  useEffect(() => {
    let active = true;
    loadClientDay(client.id, date).then(
      (day) => active && setLoaded({ ...day, date }),
      () => {},
    );
    return () => {
      active = false;
    };
  }, [client.id, date]);

  const day = loaded?.date === date ? loaded : null;
  const plan = day?.plan ?? [];
  const planned = sumMacros(plan);
  // Meals the client renamed after the plan was written still have to be shown.
  const meals = [...new Set([...client.meals, ...plan.map((i) => i.meal)])];

  function add(item: Omit<PlanInput, "date" | "meal">, meal: string) {
    setAdding(null);
    void run(async () => {
      await syncNow(); // A food or a dish that was just created has to be in the database first.
      await addPlanItems(client.id, [{ ...item, date, meal }]);
      await reload();
    });
  }

  const signed = (v: number) => format.number(Math.round(v), { signDisplay: "exceptZero" });

  return (
    <>
      <h1 className="text-2xl font-semibold break-words">{shortName(client.name) ?? t("noName")}</h1>
      <div className="flex items-center justify-between">
        <Button variant="ghost" size="icon" aria-label={td("prevDay")} onClick={() => setDate((d) => addDays(d, -1))}>
          <ChevronLeft />
        </Button>
        <p className="font-medium">
          {format.dateTime(fromDateKey(date), { weekday: "short", day: "numeric", month: "long" })}
        </p>
        <Button variant="ghost" size="icon" aria-label={td("nextDay")} onClick={() => setDate((d) => addDays(d, 1))}>
          <ChevronRight />
        </Button>
      </div>

      <Card className="gap-1 px-4 text-sm tabular-nums">
        <p>
          <span className="font-medium">{t("planned")}:</span> {line(planned)}
        </p>
        {client.targets && (
          <p>
            <span className="font-medium">{t("target")}:</span> {line(client.targets)}
            <span className="text-muted-foreground">
              {" "}
              ({t("difference", { kcal: signed(deviation(planned, client.targets).kcal) })})
            </span>
          </p>
        )}
        {day && (
          <p className="text-muted-foreground">
            {t("eaten")}: {day.eaten ? line(day.eaten) : t("nothingEaten")}
          </p>
        )}
      </Card>
      <Problem problem={problem} />

      {meals.map((meal) => (
        <Card key={meal} className="gap-2 px-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="min-w-0 font-semibold break-words">{shownName(meal)}</h2>
            <Button variant="ghost" size="sm" disabled={busy || !day} onClick={() => setAdding(meal)}>
              <Plus />
              {td("add")}
            </Button>
          </div>
          <ul className="divide-y text-sm">
            {plan
              .filter((i) => i.meal === meal)
              .map((i) => (
                <li key={i.id} className="flex items-center justify-between gap-2 py-1.5">
                  <span className="min-w-0 break-words">
                    {i.name}
                    {i.eaten && <span className="text-primary"> · {t("done")}</span>}
                    <span className="text-muted-foreground block text-xs tabular-nums">
                      {i.grams !== null && `${t("grams", { grams: i.grams })} · `}
                      {line(i)}
                    </span>
                  </span>
                  <Button
                    variant="ghost"
                    size="icon"
                    disabled={busy}
                    aria-label={t("deleteItem", { name: i.name })}
                    onClick={() =>
                      run(async () => {
                        await deletePlanItem(i.id);
                        await reload();
                      })
                    }
                  >
                    <Trash2 />
                  </Button>
                </li>
              ))}
          </ul>
        </Card>
      ))}

      {plan.length > 0 && (
        <form
          className="grid gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            void run(async () => {
              await addPlanItems(
                client.id,
                plan.map((i) => ({ ...i, date: copyTo })),
              );
              setDate(copyTo);
              if (copyTo === date) await reload();
            });
          }}
        >
          <Label htmlFor="copy-date">{t("copy")}</Label>
          <div className="flex gap-2">
            <Input
              id="copy-date"
              type="date"
              required
              value={copyTo}
              onChange={(e) => setCopyTo(e.target.value)}
              className="flex-1"
            />
            <Button type="submit" variant="outline" disabled={busy}>
              {t("copyButton")}
            </Button>
          </div>
        </form>
      )}

      <FoodDialog
        start={adding === null ? null : "search"}
        onClose={() => setAdding(null)}
        title={adding ? ts("title", { meal: shownName(adding) }) : ""}
        onQuickEntry={() => {
          setQuick(adding);
          setAdding(null);
        }}
        amount={({ resolve, ...context }) => (
          <AmountStep
            {...context}
            submitLabel={t("addToPlan")}
            amountLabel={t("amount")}
            onSave={(grams) => {
              const food = resolve();
              add(
                {
                  ...macrosForGrams(food, grams),
                  name: food.name,
                  foodId: food.id,
                  recipeId: null,
                  grams,
                  state: food.state ?? null,
                },
                adding!,
              );
            }}
          />
        )}
        recipeAmount={({ recipe, ...context }) => {
          const facts = recipeFacts(recipe, foods);
          return (
            <AmountStep
              {...context}
              food={{ name: recipe.name, ...facts.per100 }}
              submitLabel={t("addToPlan")}
              amountLabel={t("amount")}
              quick={[1, 0.5, 2].map((n) => ({
                label: tr("servingsQuick", { n, grams: Math.round(facts.servingGrams * n) }),
                grams: facts.servingGrams * n,
              }))}
              onSave={(grams) =>
                add(
                  {
                    ...macrosForGrams(facts.per100, grams),
                    name: recipe.name,
                    foodId: null,
                    recipeId: recipe.id,
                    grams,
                    state: null,
                  },
                  adding!,
                )
              }
            />
          );
        }}
      />
      <AddEntryDialog
        open={quick !== null}
        onOpenChange={(open) => !open && setQuick(null)}
        mealName={quick ? shownName(quick) : ""}
        onSave={({ note, ...macros }) =>
          add(
            { ...macros, name: note ?? shownName(quick!), foodId: null, recipeId: null, grams: null, state: null },
            quick!,
          )
        }
      />
    </>
  );
}
