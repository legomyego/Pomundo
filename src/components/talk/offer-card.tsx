"use client";

import { useMemo, useState } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { CalendarPlus, Check, MoreVertical, ShoppingCart, Trash2 } from "lucide-react";
import { useMacroLine } from "@/components/diary/macro-line";
import { useMealName } from "@/components/diary/meal-name";
import { UndoNotice } from "@/components/diary/quick-add";
import { Notice } from "@/components/layout/notice";
import { useDayContext } from "@/components/suggest/use-day-context";
import { AcceptDialog } from "@/components/talk/accept-dialog";
import { useOfferLines } from "@/components/talk/offer-lines";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { fromDateKey } from "@/lib/dates";
import type { FoodIndex } from "@/lib/foods/all-foods";
import { shortName } from "@/lib/household/types";
import { sumMacros } from "@/lib/nutrition";
import { canExtend, type AppData } from "@/lib/store/data";
import { mergeMissing } from "@/lib/suggest/day";
import { missingFor } from "@/lib/suggest/sources";
import {
  areRecipesSaved,
  canPlanOffer,
  offerActions,
  ownOffer,
  takersOf,
  useOfferUses,
  withOffer,
} from "@/lib/talk/accept";
import { parseOffer, type Offer } from "@/lib/talk/offer";
import type { Message } from "@/lib/talk/remote";
import { useToday } from "@/lib/use-today";

type Props = {
  message: Message;
  author: string;
  mine: boolean;
  data: AppData;
  foods: FoodIndex;
  onDelete: () => void;
};

/** Food in a conversation. For the one who gets it there are ways to use it. */
export function OfferCard({ message, author, mine, data, foods, onDelete }: Props) {
  const t = useTranslations("talk");
  const td = useTranslations("diary");
  const th = useTranslations("household");
  const format = useFormatter();
  const line = useMacroLine();
  const linesOf = useOfferLines();
  const offer = useMemo(() => parseOffer(message.offer), [message.offer]);

  if (!offer) {
    return (
      <div className="bg-card rounded-2xl border p-3 text-sm">
        {t("unknownOffer")}
        {message.text && <p className="mt-2 break-words whitespace-pre-wrap">{message.text}</p>}
      </div>
    );
  }
  const [first] = offer.items;
  const grams = offer.items.length === 1 && first.grams;
  const notes = offer.recipes.filter((r) => r.notes?.trim());
  return (
    <article className="bg-card grid min-w-0 gap-2 rounded-2xl border p-3 text-sm" aria-label={offer.name}>
      <div className="flex items-start gap-2">
        <div className="grid min-w-0 flex-1 gap-0.5">
          <p className="text-muted-foreground text-xs">
            {offer.kind === "meal" ? t("offerMeal", { count: offer.items.length }) : t(`offerKinds.${offer.kind}`)}
            {grams && `, ${format.number(grams, { maximumFractionDigits: 0 })}\u00a0${td("grams")}`}
            {mine && ` · ${t("youOffered")}`}
          </p>
          <p className="text-base leading-tight font-semibold break-words">{offer.name}</p>
          <p className="tabular-nums">{line(sumMacros(offer.items))}</p>
        </div>
        {mine && (
          <OfferMenu>
            <DropdownMenuItem variant="destructive" onSelect={onDelete}>
              <Trash2 />
              {t("delete")}
            </DropdownMenuItem>
          </OfferMenu>
        )}
      </div>
      {offer.kind !== "food" && <p className="text-muted-foreground break-words">{linesOf(offer).join(", ")}</p>}
      {notes.length > 0 && (
        <details>
          <summary className="text-primary cursor-pointer">{t("notes")}</summary>
          {notes.map((r, i) => (
            <div key={i} className="mt-1">
              {offer.recipes.length > 1 && <p className="font-medium break-words">{r.name}</p>}
              <p className="break-words whitespace-pre-line">{r.notes}</p>
            </div>
          ))}
        </details>
      )}
      {message.text && <p className="break-words whitespace-pre-wrap">{message.text}</p>}
      {mine && message.accepted.length > 0 && (
        <p className="text-primary flex items-start gap-1.5">
          <Check className="mt-0.5 size-4 shrink-0" aria-hidden />
          <span className="min-w-0 break-words">
            {t("accepted", {
              names: format.list(message.accepted.map((p) => shortName(p.name) ?? th("noName"))),
            })}
          </span>
        </p>
      )}
      {!mine && <Use message={message} offer={offer} author={author} data={data} foods={foods} />}
    </article>
  );
}

function OfferMenu({ children }: { children: React.ReactNode }) {
  const t = useTranslations("talk");
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" className="-mr-1 size-8" aria-label={t("actions")}>
          <MoreVertical />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">{children}</DropdownMenuContent>
    </DropdownMenu>
  );
}

type UseProps = Pick<Props, "message" | "author" | "data" | "foods"> & { offer: Offer };

/** What was done with the offer, and what can be. */
function Use({ message, offer, author, data, foods }: UseProps) {
  const t = useTranslations("talk");
  const format = useFormatter();
  const mealName = useMealName();
  const own = useMemo(
    () => ownOffer(offer, { id: message.id, at: message.at }, data.ownerId, foods),
    [offer, message.id, message.at, data.ownerId, foods],
  );
  const context = useDayContext(withOffer(data, own), own.foods, useToday());
  const { entries, planned } = useOfferUses(message.id, data);
  const [accepting, setAccepting] = useState<"diary" | "plan" | null>(null);
  /** What was done just now. */
  const [done, setDone] = useState<{ text: string; undo: (() => void) | null } | null>(null);
  const saved = areRecipesSaved(own, data);
  const takers = takersOf(own.items);

  const place = ({ date, mealId }: { date: string; mealId: string }) => {
    const meal = data.meals.find((m) => m.id === mealId);
    const day = format.dateTime(fromDateKey(date), { day: "numeric", month: "long" });
    return meal ? `${mealName(meal)}, ${day}` : day;
  };

  function buy() {
    const missing = mergeMissing(missingFor(context, takers).flat());
    setDone(
      missing.length === 0
        ? { text: t("allHome"), undo: null }
        : {
            text: t("bought", { count: missing.length }),
            undo: offerActions.toShopping(own, missing),
          },
    );
  }

  return (
    <>
      {entries.length > 0 && (
        <UndoNotice
          text={t("inDiary", { place: place(entries[0]) })}
          onUndo={() => offerActions.undoDiary(message.id)}
        />
      )}
      {planned.length > 0 && (
        <UndoNotice text={t("inPlan", { place: place(planned[0]) })} onUndo={() => offerActions.undoPlan(message.id)} />
      )}
      {done && !done.undo && <Notice>{done.text}</Notice>}
      {done?.undo && (
        <UndoNotice
          text={done.text}
          onUndo={() => {
            done.undo?.();
            setDone(null);
          }}
        />
      )}
      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" variant={entries.length > 0 ? "outline" : "default"} onClick={() => setAccepting("diary")}>
          {t(entries.length > 0 ? "toDiaryAgain" : "toDiary")}
        </Button>
        {own.recipes.length > 0 && (
          <Button
            size="sm"
            variant="outline"
            disabled={saved}
            onClick={() => setDone({ text: t("recipeSaved"), undo: offerActions.toRecipes(message.id, own) })}
          >
            {t(saved ? "inRecipes" : "toRecipes")}
          </Button>
        )}
        {takers.length > 0 && (
          <OfferMenu>
            {canExtend(data) && canPlanOffer(offer) && (
              <DropdownMenuItem onSelect={() => setAccepting("plan")}>
                <CalendarPlus />
                {t("toPlan")}
              </DropdownMenuItem>
            )}
            <DropdownMenuItem onSelect={buy}>
              <ShoppingCart />
              {t("buyMissing")}
            </DropdownMenuItem>
          </OfferMenu>
        )}
      </div>
      {accepting && (
        <AcceptDialog
          target={accepting}
          message={message.id}
          own={own}
          author={author}
          data={data}
          onClose={() => setAccepting(null)}
        />
      )}
    </>
  );
}
