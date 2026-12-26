"use client";

import { useState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useMacroLine } from "@/components/diary/macro-line";
import { AppDialog } from "@/components/layout/app-dialog";
import { conversationPath } from "@/components/talk/conversation-list";
import { useConversationName } from "@/components/talk/conversation-name";
import { useOfferLines } from "@/components/talk/offer-lines";
import { Button } from "@/components/ui/button";
import { DialogFooter } from "@/components/ui/dialog";
import { FormError } from "@/components/ui/form-error";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { newId } from "@/lib/ids";
import { sumMacros } from "@/lib/nutrition";
import { refreshConversations, useConversations } from "@/lib/talk/conversations";
import { isTooBig, type Offer } from "@/lib/talk/offer";
import { MAX_MESSAGE_CHARS, problemOf, sendMessage, type TalkProblem } from "@/lib/talk/remote";

type Props = {
  offer: Offer;
  /** The conversation it is made in. Without it the user chooses. */
  conversation?: string;
  onSent?: () => void;
  onClose: () => void;
};

/** Shows what is going to be sent, to whom, and takes a few words with it. */
export function OfferDialog({ offer, conversation, onSent, onClose }: Props) {
  const t = useTranslations("talk");
  const td = useTranslations("diary");
  const line = useMacroLine();
  const linesOf = useOfferLines();
  const nameOf = useConversationName();
  const conversations = useConversations();
  const [chosen, setChosen] = useState(conversation ?? (conversations.length === 1 ? conversations[0].id : ""));
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<TalkProblem | null>(null);
  const [sent, setSent] = useState(false);
  /** The same for every try with this recipient, so that a lost answer does not send it twice. */
  const [ids] = useState(() => new Map<string, string>());
  const tooBig = isTooBig(offer);
  const recipient = conversations.find((c) => c.id === chosen);

  async function send(e: React.FormEvent) {
    e.preventDefault();
    if (!chosen || busy || tooBig) return;
    const id = ids.get(chosen) ?? newId();
    ids.set(chosen, id);
    setBusy(true);
    setProblem(null);
    try {
      await sendMessage({ id, conversation: chosen, text, offer });
      void refreshConversations();
      if (onSent) onSent();
      else setSent(true);
    } catch (e) {
      setProblem(problemOf(e));
    } finally {
      setBusy(false);
    }
  }

  if (sent) {
    return (
      <AppDialog open onClose={onClose} title={t("sent", { name: recipient ? nameOf(recipient).title : "" })}>
        <p className="text-sm">{t("sentHint", { name: offer.name })}</p>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            {td("close")}
          </Button>
          <Button asChild>
            <Link href={conversationPath(chosen)}>{t("openConversation")}</Link>
          </Button>
        </DialogFooter>
      </AppDialog>
    );
  }

  return (
    <AppDialog open onClose={onClose} title={t("offerTitle", { name: offer.name })} hint={t("offerHint")} noFocus>
      <form className="grid min-w-0 gap-4 text-sm" onSubmit={send}>
        <div className="grid gap-1">
          <ul className="divide-y">
            {linesOf(offer).map((text, i) => (
              <li key={i} className="py-1.5 break-words">
                {text}
              </li>
            ))}
          </ul>
          <p className="font-medium tabular-nums">{line(sumMacros(offer.items))}</p>
        </div>

        {!conversation && (
          <fieldset className="grid gap-1">
            <legend className="mb-1 font-medium">{t("to")}</legend>
            {conversations.map((c) => {
              const { title, hint } = nameOf(c);
              return (
                <label key={c.id} className="flex min-h-9 items-center gap-2">
                  <input
                    type="radio"
                    name="offer-to"
                    className="accent-primary size-4 shrink-0"
                    checked={chosen === c.id}
                    onChange={() => setChosen(c.id)}
                  />
                  <span className="min-w-0 break-words">
                    {title}
                    <span className="text-muted-foreground"> · {hint}</span>
                  </span>
                </label>
              );
            })}
          </fieldset>
        )}

        <div className="grid gap-2">
          <Label htmlFor="offer-text">{t("comment")}</Label>
          <Textarea
            id="offer-text"
            rows={2}
            maxLength={MAX_MESSAGE_CHARS}
            value={text}
            onChange={(e) => setText(e.target.value)}
          />
        </div>
        {tooBig && <FormError>{t("tooBig")}</FormError>}
        {problem && <FormError>{t(`problem.${problem}`)}</FormError>}
        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose}>
            {td("cancel")}
          </Button>
          <Button type="submit" disabled={!chosen || busy || tooBig}>
            {t("send")}
          </Button>
        </DialogFooter>
      </form>
    </AppDialog>
  );
}
