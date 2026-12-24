"use client";

import { useState } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { Check, Plus, Trash2 } from "lucide-react";
import { BestBefore } from "@/components/pantry/best-before";
import { PurchaseForm } from "@/components/pantry/purchase-form";
import { usePrice } from "@/components/pantry/use-price";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/select";
import type { Food } from "@/lib/foods/types";
import { shortName } from "@/lib/household/types";
import { parseNumber } from "@/lib/numbers";
import { pantryActions } from "@/lib/pantry/actions";
import { daysLeft, lowThreshold, pricePerGram } from "@/lib/pantry/stock";
import type { PantryItem } from "@/lib/pantry/types";
import { canExtend } from "@/lib/store/data";
import { useAppData } from "@/lib/store/store";

const HISTORY = 15;

type Props = { item: PantryItem | null; food: Food | null; onClose: () => void };

/** One food of the stock: buy more, correct, threshold and history. */
export function ItemDialog({ item, food, onClose }: Props) {
  const t = useTranslations("pantry");
  const td = useTranslations("diary");
  return (
    <Dialog open={item !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        closeLabel={td("close")}
        className="max-h-[calc(100dvh-2rem)] overflow-y-auto"
        onOpenAutoFocus={(e) => e.preventDefault()}
      >
        <DialogHeader>
          <DialogTitle className="pr-6 leading-tight">{food?.name ?? t("unknownFood")}</DialogTitle>
        </DialogHeader>
        {item && <ItemDetails item={item} food={food} onClose={onClose} />}
      </DialogContent>
    </Dialog>
  );
}

function ItemDetails({ item, food, onClose }: { item: PantryItem; food: Food | null; onClose: () => void }) {
  const t = useTranslations("pantry");
  const format = useFormatter();
  const price = usePrice();
  const data = useAppData();
  const [buying, setBuying] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [now] = useState(() => Date.now());

  if (!data) return null;
  if (buying && food) {
    return (
      <>
        <DialogDescription className="sr-only">{t("buy")}</DialogDescription>
        <PurchaseForm
          food={food}
          resolve={() => food}
          packageGrams={item.packageGrams}
          onBack={() => setBuying(false)}
          onDone={() => setBuying(false)}
        />
      </>
    );
  }

  const days = daysLeft(item, data.moves, now);
  const perGram = pricePerGram(item.id, data.moves);
  const people = data.people ?? [];
  const history = data.moves
    .filter((m) => m.itemId === item.id)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, HISTORY);

  return (
    <>
      <DialogDescription asChild>
        <div className="space-y-1">
          <p className="text-foreground text-xl font-semibold tabular-nums">{t("left", { grams: item.gramsLeft })}</p>
          {days !== null && <p>{t("daysLeft", { days })}</p>}
          {perGram !== null && <p>{t("price", { price: price(perGram * 1000) })}</p>}
        </div>
      </DialogDescription>

      {food && (
        <Button onClick={() => setBuying(true)}>
          <Plus />
          {t("buy")}
        </Button>
      )}

      <div className="grid grid-cols-2 items-end gap-3">
        <GramsForm id="stock-left" label={t("correct")} min={0} onSave={(g) => pantryActions.correct(item, g)} />
        <GramsForm id="stock-discard" label={t("discard")} min={1} onSave={(g) => pantryActions.discard(item, g)} />
      </div>

      {canExtend(data) && item.gramsLeft > 0 && <BestBefore item={item} />}

      <Threshold item={item} />

      {history.length > 0 && (
        <details>
          <summary className="cursor-pointer text-sm font-medium">{t("history")}</summary>
          <ul className="mt-2 divide-y text-sm">
            {history.map((m) => (
              <li key={m.id} className="flex justify-between gap-3 py-1.5">
                <span>
                  {t(`reasons.${m.reason}`)}
                  <span className="text-muted-foreground">
                    {" "}
                    · {format.dateTime(new Date(m.createdAt), { day: "numeric", month: "short" })}
                    {people.length > 1 &&
                      ` · ${shortName(people.find((p) => p.id === m.userId)?.name ?? null) ?? t("somebody")}`}
                    {m.priceCents !== null && ` · ${price(m.priceCents)}`}
                  </span>
                </span>
                <span className="tabular-nums">
                  {t("amount", { delta: format.number(m.deltaGrams, { signDisplay: "always" }) })}
                </span>
              </li>
            ))}
          </ul>
        </details>
      )}

      <Button
        variant="ghost"
        size="sm"
        className="text-destructive justify-self-start"
        onClick={() => setRemoving(true)}
      >
        <Trash2 />
        {t("remove")}
      </Button>
      <ConfirmDialog
        open={removing}
        onOpenChange={setRemoving}
        title={t("removeTitle", { name: food?.name ?? t("unknownFood") })}
        text={t("removeText")}
        confirmLabel={t("remove")}
        onConfirm={() => {
          pantryActions.remove(item);
          onClose();
        }}
      />
    </>
  );
}

type GramsFormProps = { id: string; label: string; min: number; initial?: string; onSave: (grams: number) => void };

function GramsForm({ id, label, min, initial = "", onSave }: GramsFormProps) {
  const t = useTranslations("pantry");
  const [value, setValue] = useState(initial);
  const [invalid, setInvalid] = useState(false);
  return (
    <form
      className="grid gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        const grams = parseNumber(value);
        if (grams === null || !(grams >= min && grams <= 1_000_000)) {
          setInvalid(true);
          return;
        }
        onSave(grams);
        setValue(initial && value);
      }}
    >
      <Label htmlFor={id} className="leading-tight">
        {label}
      </Label>
      <div className="flex gap-1">
        <Input
          id={id}
          inputMode="decimal"
          autoComplete="off"
          value={value}
          aria-invalid={invalid || undefined}
          onChange={(e) => {
            setValue(e.target.value);
            setInvalid(false);
          }}
        />
        <Button type="submit" variant="outline" size="icon" aria-label={`${t("save")}: ${label}`}>
          <Check />
        </Button>
      </div>
      {invalid && (
        <p className="text-destructive text-xs" role="alert">
          {t("invalid")}
        </p>
      )}
    </form>
  );
}

function Threshold({ item }: { item: PantryItem }) {
  const t = useTranslations("pantry");
  const saved = item.lowThresholdGrams === null ? "auto" : item.lowThresholdGrams === 0 ? "never" : "custom";
  const [mode, setMode] = useState<"auto" | "custom" | "never">(saved);
  const now = lowThreshold(item);
  return (
    <div className="grid gap-2">
      <Label htmlFor="stock-threshold">{t("threshold")}</Label>
      <NativeSelect
        id="stock-threshold"
        value={mode}
        onChange={(e) => {
          const next = e.target.value as typeof mode;
          setMode(next);
          if (next !== "custom") pantryActions.setThreshold(item, next === "auto" ? null : 0);
        }}
      >
        {(["auto", "custom", "never"] as const).map((m) => (
          <option key={m} value={m}>
            {t(`thresholds.${m}`)}
          </option>
        ))}
      </NativeSelect>
      {mode === "custom" && (
        <GramsForm
          id="stock-threshold-grams"
          label={t("thresholdGrams")}
          min={1}
          initial={item.lowThresholdGrams ? String(item.lowThresholdGrams).replace(".", ",") : ""}
          onSave={(grams) => pantryActions.setThreshold(item, grams)}
        />
      )}
      {now !== null && <p className="text-muted-foreground text-xs">{t("thresholdNow", { grams: now })}</p>}
    </div>
  );
}
