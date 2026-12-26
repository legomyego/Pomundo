"use client";

import { AppDialog } from "@/components/layout/app-dialog";
import { useState } from "react";
import { useTranslations } from "next-intl";
import { Check, Plus, Trash2 } from "lucide-react";
import { BestBefore } from "@/components/pantry/best-before";
import { EatServing, UndoCooking } from "@/components/pantry/dish-actions";
import { GramsLeft } from "@/components/pantry/grams-left";
import { MoveHistory } from "@/components/pantry/move-history";
import { PurchaseForm } from "@/components/pantry/purchase-form";
import { ServingsLeft } from "@/components/pantry/servings-left";
import { usePrice } from "@/components/pantry/use-price";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { DialogDescription } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/select";
import { useFoodIndex } from "@/lib/foods/all-foods";
import { dishRef, isDish } from "@/lib/foods/kinds";
import type { Food } from "@/lib/foods/types";
import { MAX_STOCK_GRAMS } from "@/lib/max-amounts";
import { formatInput, parseNumber } from "@/lib/numbers";
import { pantryActions } from "@/lib/pantry/actions";
import { priceList, servingCost } from "@/lib/pantry/cost";
import { daysLeft, isUnknownAmount, lowThreshold, pricePerGram } from "@/lib/pantry/stock";
import type { PantryItem } from "@/lib/pantry/types";
import { canExtend } from "@/lib/store/data";
import { useAppData } from "@/lib/store/store";

type Props = { item: PantryItem | null; food: Food | null; onClose: () => void };

/** One food of the stock: buy more, correct, threshold and history. */
export function ItemDialog({ item, food, onClose }: Props) {
  const t = useTranslations("pantry");
  return (
    <AppDialog open={item !== null} onClose={onClose} title={food?.name ?? t("unknownFood")} noFocus>
      {item && <ItemDetails item={item} food={food} onClose={onClose} />}
    </AppDialog>
  );
}

function ItemDetails({ item, food, onClose }: { item: PantryItem; food: Food | null; onClose: () => void }) {
  const t = useTranslations("pantry");
  const tc = useTranslations("cooking");
  const price = usePrice();
  const data = useAppData();
  const foods = useFoodIndex(data);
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

  const unknown = isUnknownAmount(item);
  const days = daysLeft(item, data.moves, now);
  const perGram = pricePerGram(item.id, data.moves);
  const dish = food !== null && isDish(food);
  const recipe = dish ? data.recipes.find((r) => dishRef(r.id) === food.sourceRef) : undefined;
  const cost = recipe ? servingCost(recipe, priceList(data, foods), foods) : null;

  return (
    <>
      <DialogDescription asChild>
        <div className="space-y-1">
          <p className="text-foreground text-xl font-semibold tabular-nums">
            {dish ? <ServingsLeft item={item} food={food} /> : <GramsLeft item={item} />}
          </p>
          {unknown && <p>{t("unknownHint")}</p>}
          {days !== null && <p>{t("daysLeft", { days })}</p>}
          {perGram !== null && <p>{t("price", { price: price(perGram * 1000) })}</p>}
          {cost && (
            <p>
              {tc("cost", { price: price(cost.cents) })}
              {cost.unpriced.length > 0 && ` ${tc("costWithout", { foods: cost.unpriced.join(", ") })}`}
            </p>
          )}
        </div>
      </DialogDescription>

      {dish ? (
        <>
          <EatServing item={item} food={food} data={data} foods={foods} />
          <UndoCooking item={item} data={data} onDone={onClose} />
        </>
      ) : (
        food && (
          <Button onClick={() => setBuying(true)}>
            <Plus />
            {t("buy")}
          </Button>
        )
      )}

      <div className="grid grid-cols-2 items-end gap-3">
        <GramsForm id="stock-left" label={t("correct")} min={0} onSave={(g) => pantryActions.correct(item, g)} />
        {!unknown && (
          <GramsForm id="stock-discard" label={t("discard")} min={1} onSave={(g) => pantryActions.discard(item, g)} />
        )}
        {!dish && (
          <GramsForm
            // Another weight comes with a purchase: the field has to show it.
            key={item.packageGrams}
            id="stock-package"
            label={t("package")}
            min={1}
            initial={formatInput(item.packageGrams)}
            onSave={(g) => pantryActions.setPackage(item, g)}
          />
        )}
      </div>
      {!dish && !unknown && item.gramsLeft > 0 && (
        <Button
          variant="outline"
          size="sm"
          className="justify-self-start"
          onClick={() => pantryActions.forgetAmount(item)}
        >
          {t("forget")}
        </Button>
      )}

      {canExtend(data) && item.gramsLeft > 0 && <BestBefore item={item} />}

      {!dish && !unknown && <Threshold item={item} />}

      <MoveHistory item={item} food={food} data={data} foods={foods} />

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
        if (grams === null || !(grams >= min && grams <= MAX_STOCK_GRAMS)) {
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
          initial={formatInput(item.lowThresholdGrams || null)}
          onSave={(grams) => pantryActions.setThreshold(item, grams)}
        />
      )}
      {now !== null && <p className="text-muted-foreground text-xs">{t("thresholdNow", { grams: now })}</p>}
    </div>
  );
}
