"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import Link from "next/link";
import { useFormatter, useTranslations } from "next-intl";
import { CalendarDays, Image as ImageIcon, Plus, Search } from "lucide-react";
import { DayList } from "@/components/diary/from-day-dialog";
import { useMealName } from "@/components/diary/meal-name";
import { AppDialog } from "@/components/layout/app-dialog";
import { Loading } from "@/components/layout/loading";
import { MessageField } from "@/components/layout/message-field";
import { NeedsAccount } from "@/components/layout/needs-account";
import { NeedsDatabase } from "@/components/layout/needs-database";
import { SectionHeader } from "@/components/layout/section-header";
import { RecipeAmountStep } from "@/components/recipes/recipe-amount-step";
import { AmountStep } from "@/components/scanner/amount-step";
import { FoodDialog } from "@/components/search/search-dialog";
import { DeleteItem } from "@/components/talk/actions-menu";
import { useConversationName } from "@/components/talk/conversation-name";
import { OfferCard } from "@/components/talk/offer-card";
import { OfferDialog } from "@/components/talk/offer-dialog";
import { PhotoCard } from "@/components/talk/photo-card";
import { PhotoDialog } from "@/components/talk/photo-dialog";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { FormError } from "@/components/ui/form-error";
import { fromDateKey, toDateKey } from "@/lib/dates";
import { useDraft } from "@/lib/drafts";
import { useFoodIndex, type FoodIndex } from "@/lib/foods/all-foods";
import { shortName } from "@/lib/household/types";
import { newId } from "@/lib/ids";
import { foodPortion, recipePortion } from "@/lib/planner/portion";
import type { AppData } from "@/lib/store/data";
import { useAppData } from "@/lib/store/store";
import { useSyncStatus } from "@/lib/store/sync";
import { refreshConversations, useConversations } from "@/lib/talk/conversations";
import { makeOffer, offerPortion, type Offer } from "@/lib/talk/offer";
import {
  deleteMessage,
  MAX_MESSAGE_CHARS,
  problemOf,
  sendMessage,
  type Message,
  type TalkProblem,
} from "@/lib/talk/remote";
import { useMessages } from "@/lib/talk/use-messages";
import { cn } from "@/lib/utils";
import { useToday } from "@/lib/use-today";

/** Messages and offers of food between the user and the family, a trainer or a client. */
export function ConversationView({ id }: { id: string }) {
  const t = useTranslations("talk");
  const data = useAppData();
  const status = useSyncStatus();
  if (!data) return <Loading />;
  if (!data.ownerId || status === "signed_out") {
    return (
      <section className="space-y-4">
        <SectionHeader title={t("title")} back="/family" />
        <NeedsAccount />
      </section>
    );
  }
  return <Talk key={`${data.ownerId}|${id}`} id={id} data={data} />;
}

/** How far from the end still counts as the end: a new message moves the screen only for who is there. */
const NEAR_END_PX = 160;

function Talk({ id, data }: { id: string; data: AppData }) {
  const t = useTranslations("talk");
  const tt = useTranslations("trainer");
  const th = useTranslations("household");
  const nameOf = useConversationName();
  const conversation = useConversations().find((c) => c.id === id);
  const foods = useFoodIndex(data);
  const { messages, hasMore, problem, refresh, loadOlder } = useMessages(id);
  const { value: draft, set: setDraft } = useDraft(`talk/${id}`, "");
  /** The text on its way. */
  const [sending, setSending] = useState<string | null>(null);
  const [error, setError] = useState<TalkProblem | null>(null);
  const [deleting, setDeleting] = useState<string | null>(null);
  /** The last text that was tried: the same one keeps its id, so that a lost answer does not send it twice. */
  const attempt = useRef({ text: "", id: "" });

  const end = useRef<HTMLDivElement>(null);
  const atEnd = useRef(true);
  /** The height of the page before older messages are put above. */
  const heightBefore = useRef<number | null>(null);
  const firstId = messages?.[0]?.id;
  const lastId = messages?.at(-1)?.id;

  useEffect(() => {
    const onScroll = () => {
      const { scrollHeight } = document.documentElement;
      atEnd.current = window.innerHeight + window.scrollY > scrollHeight - NEAR_END_PX;
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);
  useEffect(() => {
    if (atEnd.current || sending !== null) end.current?.scrollIntoView({ block: "end" });
  }, [lastId, sending]);
  useLayoutEffect(() => {
    if (heightBefore.current === null) return;
    window.scrollBy(0, document.documentElement.scrollHeight - heightBefore.current);
    heightBefore.current = null;
  }, [firstId]);

  async function send() {
    const text = draft.trim();
    if (!text || sending !== null) return;
    if (attempt.current.text !== text) attempt.current = { text, id: newId() };
    setDraft("");
    setError(null);
    setSending(text);
    try {
      await sendMessage({ id: attempt.current.id, conversation: id, text });
      attempt.current = { text: "", id: "" };
      await refresh();
    } catch (e) {
      setDraft(text); // to send it again
      setError(problemOf(e));
    } finally {
      setSending(null);
    }
  }

  async function remove(message: string) {
    setError(null);
    try {
      await deleteMessage(message);
      await refresh();
      void refreshConversations();
    } catch (e) {
      setError(problemOf(e));
    }
  }

  const { title, hint } = conversation ? nameOf(conversation) : { title: t("one"), hint: "" };
  const closed = problem === "gone";
  return (
    <section className="space-y-4">
      <div>
        <SectionHeader title={title} back="/family">
          {conversation?.kind === "client" && conversation.person && (
            <Button asChild variant="outline" size="sm">
              <Link href={`/clients?id=${conversation.person.id}`} prefetch>
                <CalendarDays />
                {t("clientPlan")}
              </Link>
            </Button>
          )}
        </SectionHeader>
        {hint && <p className="text-muted-foreground pl-8 text-sm break-words">{hint}</p>}
      </div>

      {!messages && !problem && <p className="text-muted-foreground text-sm">{tt("loading")}</p>}
      {problem === "not_ready" && <NeedsDatabase known file="20261226120000_messages.sql" />}
      {closed && <p className="text-sm">{t("problem.gone")}</p>}
      {problem === "failed" && !messages && <FormError>{t("problem.failed")}</FormError>}
      {messages?.length === 0 && !closed && <p className="text-muted-foreground text-sm">{t("empty")}</p>}

      {messages && !closed && (
        <>
          {hasMore && (
            <Button
              variant="outline"
              className="w-full"
              onClick={() => {
                heightBefore.current = document.documentElement.scrollHeight;
                void loadOlder();
              }}
            >
              {t("older")}
            </Button>
          )}
          <Messages
            messages={messages}
            withNames={conversation?.kind === "family"}
            authorOf={(m) => shortName(m.authorName) ?? th("noName")}
            data={data}
            foods={foods}
            onDelete={setDeleting}
          />
          {sending !== null && (
            <div className="ml-auto w-fit max-w-[85%]">
              <p className={cn(BUBBLE, "bg-secondary text-secondary-foreground")}>{sending}</p>
              <p className="text-muted-foreground mt-0.5 text-right text-xs">{t("sending")}</p>
            </div>
          )}
        </>
      )}

      {!closed && problem !== "not_ready" && (
        <form
          className="bg-background sticky bottom-[calc(3.75rem+env(safe-area-inset-bottom))] grid gap-2 border-t py-3"
          onSubmit={(e) => {
            e.preventDefault();
            // React passes on the submits of the windows opened from this form too.
            if (e.target === e.currentTarget) void send();
          }}
        >
          {error && <FormError>{t(`problem.${error}`)}</FormError>}
          {!error && problem === "failed" && messages && <FormError>{t("offline")}</FormError>}
          <MessageField
            label={t("message")}
            placeholder={t("message")}
            sendLabel={t("send")}
            maxLength={MAX_MESSAGE_CHARS}
            value={draft}
            busy={sending !== null}
            onChange={setDraft}
            onSend={() => void send()}
            start={<AddMenu conversation={id} data={data} foods={foods} onSent={refresh} />}
          />
        </form>
      )}
      <div ref={end} className="scroll-mb-24" />

      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={(open) => !open && setDeleting(null)}
        title={t("deleteTitle")}
        text={t("deleteText")}
        confirmLabel={t("delete")}
        onConfirm={() => deleting && void remove(deleting)}
      />
    </section>
  );
}

const BUBBLE = "rounded-2xl px-3 py-2 text-left text-sm break-words whitespace-pre-wrap";

type MessagesProps = {
  messages: Message[];
  /** Where more than two people write. */
  withNames: boolean;
  authorOf: (message: Message) => string;
  data: AppData;
  foods: FoodIndex;
  onDelete: (id: string) => void;
};

function Messages({ messages, withNames, authorOf, data, foods, onDelete }: MessagesProps) {
  const td = useTranslations("diary");
  const format = useFormatter();
  const today = useToday();
  const dayOf = (m: Message) => toDateKey(new Date(m.at));
  return (
    <ul className="grid gap-3 [overflow-anchor:none]" aria-live="polite">
      {messages.map((m, i) => {
        const day = dayOf(m);
        const mine = m.authorId === data.ownerId;
        const newDay = i === 0 || dayOf(messages[i - 1]) !== day;
        const named = withNames && !mine && (newDay || messages[i - 1].authorId !== m.authorId);
        return (
          <li key={m.id} className="grid min-w-0 gap-1">
            {newDay && (
              <p className="text-muted-foreground py-1 text-center text-xs">
                {day === today
                  ? td("today")
                  : format.dateTime(fromDateKey(day), { weekday: "short", day: "numeric", month: "long" })}
              </p>
            )}
            <div
              className={cn(
                "min-w-0",
                mine && "ml-auto",
                m.offer ? "w-[92%]" : m.photo ? "w-[75%]" : "w-fit max-w-[85%]",
              )}
            >
              {named && <p className="text-muted-foreground mb-0.5 px-1 text-xs break-words">{authorOf(m)}</p>}
              {m.offer ? (
                <OfferCard
                  message={m}
                  author={authorOf(m)}
                  mine={mine}
                  data={data}
                  foods={foods}
                  onDelete={() => onDelete(m.id)}
                />
              ) : m.photo ? (
                <PhotoCard
                  message={m}
                  photo={m.photo}
                  author={authorOf(m)}
                  mine={mine}
                  onDelete={() => onDelete(m.id)}
                />
              ) : mine ? (
                <DropdownMenu>
                  <DropdownMenuTrigger
                    className={cn(
                      BUBBLE,
                      "bg-secondary text-secondary-foreground focus-visible:ring-ring/50 block max-w-full outline-none focus-visible:ring-[3px]",
                    )}
                  >
                    {m.text}
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    <DeleteItem onDelete={() => onDelete(m.id)} />
                  </DropdownMenuContent>
                </DropdownMenu>
              ) : (
                <p className={cn(BUBBLE, "bg-card border")}>{m.text}</p>
              )}
              <p className={cn("text-muted-foreground mt-0.5 px-1 text-xs tabular-nums", mine && "text-right")}>
                {format.dateTime(new Date(m.at), { hour: "2-digit", minute: "2-digit" })}
              </p>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

type AddMenuProps = { conversation: string; data: AppData; foods: FoodIndex; onSent: () => Promise<void> };

/** "+" before the field: sends a photo, or picks a food, a dish or a meal of the diary and offers it here. */
function AddMenu({ conversation, data, foods, onSent }: AddMenuProps) {
  const t = useTranslations("talk");
  const tr = useTranslations("trainer");
  const mealName = useMealName();
  const today = useToday();
  const [picking, setPicking] = useState<"food" | "diary" | null>(null);
  const [offer, setOffer] = useState<Offer | null>(null);
  const [photo, setPhoto] = useState<File | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  function pick(picked: Offer) {
    setPicking(null);
    setOffer(picked);
  }

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button type="button" variant="outline" size="icon" className="shrink-0" aria-label={t("add")}>
            <Plus />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" side="top">
          <DropdownMenuItem onSelect={() => fileRef.current?.click()}>
            <ImageIcon />
            {t("photo")}
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => setPicking("food")}>
            <Search />
            {t("pickFood")}
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => setPicking("diary")}>
            <CalendarDays />
            {t("pickDiary")}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      {/* On a phone it asks: the camera or the gallery. */}
      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          setPhoto(e.target.files?.[0] ?? null);
          e.target.value = ""; // the same photo can be chosen again
        }}
      />

      <FoodDialog
        start={picking === "food" ? "search" : null}
        onClose={() => setPicking(null)}
        title={t("offerFood")}
        withCooked
        amount={({ resolve, ...context }) => (
          <AmountStep
            {...context}
            submitLabel={t("next")}
            amountLabel={tr("amount")}
            onSave={(grams) => {
              const food = resolve();
              // It may have been saved just now, by its barcode.
              pick(offerPortion(foodPortion(food, grams), new Map(foods).set(food.id, food), data));
            }}
          />
        )}
        recipeAmount={(context) => (
          <RecipeAmountStep
            {...context}
            submitLabel={t("next")}
            amountLabel={tr("amount")}
            onSave={(grams, { per100 }) =>
              pick(offerPortion(recipePortion(context.recipe, per100, grams), foods, data))
            }
          />
        )}
      />
      <AppDialog
        open={picking === "diary"}
        onClose={() => setPicking(null)}
        title={t("offerFood")}
        hint={t("pickDiaryHint")}
        placement="top"
        noFocus
      >
        <DayList
          entries={data.entries}
          meals={data.meals}
          date={null}
          today={today}
          mealName={mealName}
          onAdd={(entries, name) => {
            const meal = data.meals.find((m) => m.id === entries[0].mealId);
            const title = entries.length > 1 && meal ? mealName(meal) : (entries[0].note ?? name);
            pick(makeOffer(title, entries, foods, data));
          }}
        />
      </AppDialog>
      {offer && (
        <OfferDialog
          offer={offer}
          conversation={conversation}
          onSent={() => {
            setOffer(null);
            void onSent();
          }}
          onClose={() => setOffer(null)}
        />
      )}
      {photo && (
        <PhotoDialog
          file={photo}
          conversation={conversation}
          onSent={() => {
            setPhoto(null);
            void onSent();
          }}
          onClose={() => setPhoto(null)}
        />
      )}
    </>
  );
}
