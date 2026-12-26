"use client";

import { useState } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { Check, Pencil, X } from "lucide-react";
import { usePrice } from "@/components/pantry/use-price";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { FoodIndex } from "@/lib/foods/all-foods";
import { isDish } from "@/lib/foods/kinds";
import type { Food } from "@/lib/foods/types";
import { shortName } from "@/lib/household/types";
import { parseNumber } from "@/lib/numbers";
import { pantryActions } from "@/lib/pantry/actions";
import { cookedInto } from "@/lib/pantry/cook";
import { withoutTakenBack } from "@/lib/pantry/purchases";
import { isUnknownAmount } from "@/lib/pantry/stock";
import type { PantryItem, PantryMove } from "@/lib/pantry/types";
import type { AppData } from "@/lib/store/data";

const HISTORY = 15;
const MAX_PRICE = 100_000;

type Props = { item: PantryItem; food: Food | null; data: AppData; foods: FoodIndex };

/** What happened to a food of the stock. The price of a purchase can be corrected here. */
export function MoveHistory({ item, food, data, foods }: Props) {
  const t = useTranslations("pantry");
  const tc = useTranslations("cooking");
  const format = useFormatter();
  const price = usePrice();
  const [fixing, setFixing] = useState<string | null>(null);
  const dish = food !== null && isDish(food);
  const people = data.people ?? [];
  const history = withoutTakenBack(data.moves.filter((m) => m.itemId === item.id))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, HISTORY);
  if (history.length === 0) return null;

  const reason = (m: PantryMove) => {
    if (dish && m.reason === "purchase") return tc("cooked");
    const into = cookedInto(m, data, foods);
    return into ? tc("into", { dish: into.name }) : t(`reasons.${m.reason}`);
  };

  return (
    <details>
      <summary className="cursor-pointer text-sm font-medium">{t("history")}</summary>
      <ul className="mt-2 divide-y text-sm">
        {history.map((m) => (
          <li key={m.id} className="py-1.5">
            <div className="flex items-center justify-between gap-3">
              <span className="min-w-0 break-words">
                {reason(m)}
                <span className="text-muted-foreground">
                  {" "}
                  · {format.dateTime(new Date(m.createdAt), { day: "numeric", month: "short" })}
                  {people.length > 1 &&
                    ` · ${shortName(people.find((p) => p.id === m.userId)?.name ?? null) ?? t("somebody")}`}
                </span>
                {!dish && m.reason === "purchase" && (
                  <Button
                    variant="link"
                    size="sm"
                    className="h-auto px-1 py-0"
                    aria-label={t("fixPrice")}
                    onClick={() => setFixing(m.id)}
                  >
                    {m.priceCents === null ? t("noPrice") : price(m.priceCents)}
                    <Pencil className="size-3" />
                  </Button>
                )}
              </span>
              <span className="shrink-0 tabular-nums">
                {isUnknownAmount({ gramsLeft: Math.abs(m.deltaGrams) })
                  ? "?"
                  : t("amount", { delta: format.number(m.deltaGrams, { signDisplay: "always" }) })}
              </span>
            </div>
            {fixing === m.id && <PriceForm purchase={m} onClose={() => setFixing(null)} />}
          </li>
        ))}
      </ul>
    </details>
  );
}

function PriceForm({ purchase, onClose }: { purchase: PantryMove; onClose: () => void }) {
  const t = useTranslations("pantry");
  const td = useTranslations("diary");
  const [value, setValue] = useState(
    purchase.priceCents === null ? "" : (purchase.priceCents / 100).toFixed(2).replace(".", ","),
  );
  const euros = parseNumber(value);
  const valid = euros === null || euros <= MAX_PRICE;
  return (
    <form
      className="flex items-center gap-1 py-1"
      onSubmit={(e) => {
        e.preventDefault();
        if (!valid) return;
        pantryActions.fixPrice(purchase, euros === null ? null : Math.round(euros * 100));
        onClose();
      }}
    >
      <Input
        autoFocus
        inputMode="decimal"
        autoComplete="off"
        aria-label={t("wholePrice")}
        placeholder={t("wholePrice")}
        value={value}
        aria-invalid={!valid || undefined}
        onChange={(e) => setValue(e.target.value)}
      />
      <Button type="submit" variant="outline" size="icon" aria-label={t("save")}>
        <Check />
      </Button>
      <Button type="button" variant="ghost" size="icon" aria-label={td("cancel")} onClick={onClose}>
        <X />
      </Button>
    </form>
  );
}
