"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { SendHorizontal, SquarePen } from "lucide-react";
import { AiLeft, useAiProblem } from "@/components/ai/ai-notice";
import { ProposalCard } from "@/components/ai/proposal-card";
import { useMealName } from "@/components/diary/meal-name";
import { SectionHeader } from "@/components/layout/section-header";
import { Button } from "@/components/ui/button";
import { loadExchanges, saveExchanges, toTurns, type Exchange } from "@/lib/ai/chat-history";
import { askChat, isTired, useAiStatus } from "@/lib/ai/client";
import { buildContext } from "@/lib/ai/context";
import { resolveProposal, splitAnswer } from "@/lib/ai/proposal";
import { MAX_QUESTION_CHARS, type AiStatus } from "@/lib/ai/types";
import { useDraft } from "@/lib/drafts";
import { useFoodIndex, useOtherFoods } from "@/lib/foods/all-foods";
import { newId } from "@/lib/ids";
import type { AppData } from "@/lib/store/data";
import { useAppData } from "@/lib/store/store";

const EXAMPLES = ["cook", "ate", "protein"] as const;

export function ChatView() {
  const t = useTranslations("ai");
  const data = useAppData();
  const status = useAiStatus();
  const problemText = useAiProblem();

  if (!data) return <SectionHeader title={t("title")} />;
  if (!status || status.problem) {
    return (
      <section className="space-y-4">
        <SectionHeader title={t("title")} />
        <p className="text-muted-foreground text-sm break-words">
          {status?.problem ? problemText(status.problem, null) : t("checking")}
        </p>
        {status?.problem === "signed_out" && (
          <Button asChild variant="outline">
            <Link href="/profile">{t("toProfile")}</Link>
          </Button>
        )}
      </section>
    );
  }
  // Another account has another talk.
  return <Chat key={data.ownerId} data={data} status={status} />;
}

function Chat({ data, status }: { data: AppData; status: AiStatus }) {
  const t = useTranslations("ai");
  const tf = useTranslations("food");
  const mealName = useMealName();
  const problemText = useAiProblem();
  const foods = useFoodIndex(data);
  const catalog = useOtherFoods(data);
  const [exchanges, setExchanges] = useState(() => loadExchanges(data.ownerId));
  const { value: draft, set: setDraft } = useDraft("chat", "");
  const [asking, setAsking] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const end = useRef<HTMLDivElement>(null);
  const tired = isTired(status);

  useEffect(() => {
    end.current?.scrollIntoView({ block: "end" });
  }, [exchanges.length, asking, error]);

  /** The answer comes seconds later, and by then a proposal above it may have been added. */
  const latest = useRef(exchanges);
  function update(change: (all: Exchange[]) => Exchange[]) {
    latest.current = change(latest.current);
    setExchanges(latest.current);
    saveExchanges(data.ownerId, latest.current);
  }

  async function send(text: string) {
    const question = text.trim();
    if (!question || asking !== null) return;
    setDraft("");
    setError(null);
    setAsking(question);
    const context = buildContext(data, foods, mealName, new Date());
    const answer = await askChat({ turns: toTurns(exchanges, question, context), context: context.text });
    setAsking(null);
    if ("error" in answer) {
      setDraft(question); // to send it again
      setError(problemText(answer.error, answer.usage));
      return;
    }
    const { text: reply, raw } = splitAnswer(answer.result);
    const stateWords = { raw: tf("stateWords.raw"), dry: tf("stateWords.dry"), cooked: tf("stateWords.cooked") };
    const proposal = resolveProposal(raw, context, data, foods, catalog, stateWords);
    update((all) => [...all, { id: newId(), question, answer: reply, proposal, addedIds: null }]);
  }

  return (
    <section className="space-y-4">
      <SectionHeader title={t("title")}>
        {exchanges.length > 0 && (
          <Button
            variant="ghost"
            size="icon"
            aria-label={t("newChat")}
            disabled={asking !== null}
            onClick={() => {
              update(() => []);
              setError(null);
            }}
          >
            <SquarePen />
          </Button>
        )}
      </SectionHeader>

      {exchanges.length === 0 && asking === null && (
        <div className="grid gap-3 text-sm">
          <p>{t("intro")}</p>
          <p className="text-muted-foreground">{t("privacy")}</p>
          {EXAMPLES.map((key) => (
            <Button
              key={key}
              variant="outline"
              className="h-auto min-h-9 justify-start text-left whitespace-normal"
              disabled={tired}
              onClick={() => send(t(`examples.${key}`))}
            >
              {t(`examples.${key}`)}
            </Button>
          ))}
        </div>
      )}

      <div className="grid gap-4" aria-live="polite">
        {exchanges.map((e) => (
          <div key={e.id} className="grid gap-3">
            <Question text={e.question} />
            {e.answer && <p className="text-sm break-words whitespace-pre-wrap">{e.answer}</p>}
            {e.proposal && (
              <ProposalCard
                proposal={e.proposal}
                addedIds={e.addedIds}
                data={data}
                foods={foods}
                mealName={mealName}
                onChange={(addedIds) => update((all) => all.map((x) => (x.id === e.id ? { ...x, addedIds } : x)))}
              />
            )}
            {!e.answer && !e.proposal && <p className="text-muted-foreground text-sm">{t("empty")}</p>}
          </div>
        ))}
        {asking !== null && (
          <>
            <Question text={asking} />
            <p className="text-muted-foreground animate-pulse text-sm">{t("thinking")}</p>
          </>
        )}
      </div>

      <form
        className="bg-background sticky bottom-[calc(3.75rem+env(safe-area-inset-bottom))] grid gap-2 border-t py-3"
        onSubmit={(e) => {
          e.preventDefault();
          void send(draft);
        }}
      >
        {(tired || error) && (
          <p className={tired ? "bg-muted rounded-md px-3 py-2 text-sm" : "text-destructive text-sm"} role="alert">
            {tired ? problemText("tired", status.usage) : error}{" "}
            {tired && (
              <Link href="/profile#ai" className="text-primary underline underline-offset-4">
                {t("connectOwn")}
              </Link>
            )}
          </p>
        )}
        <div className="flex items-end gap-2">
          <textarea
            rows={1}
            aria-label={t("question")}
            placeholder={t("placeholder")}
            maxLength={MAX_QUESTION_CHARS}
            value={draft}
            disabled={tired}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              // Enter sends on a computer; on a phone it makes a new line and the button sends.
              const isPhone = window.matchMedia("(pointer: coarse)").matches;
              if (e.key === "Enter" && !e.shiftKey && !isPhone && !e.nativeEvent.isComposing) {
                e.preventDefault();
                void send(draft);
              }
            }}
            className="border-input bg-background focus-visible:border-ring focus-visible:ring-ring/50 field-sizing-content max-h-40 min-h-9 w-full min-w-0 resize-none rounded-md border px-3 py-1.5 text-base shadow-xs outline-none focus-visible:ring-[3px] disabled:opacity-50 md:text-sm"
          />
          <Button
            type="submit"
            size="icon"
            className="shrink-0"
            aria-label={t("send")}
            disabled={tired || asking !== null || !draft.trim()}
          >
            <SendHorizontal />
          </Button>
        </div>
        <AiLeft status={status} />
      </form>
      <div ref={end} className="scroll-mb-24" />
    </section>
  );
}

function Question({ text }: { text: string }) {
  return (
    <p className="bg-muted ml-auto max-w-[85%] rounded-lg px-3 py-2 text-sm break-words whitespace-pre-wrap">{text}</p>
  );
}
