"use client";

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { AppDialog } from "@/components/layout/app-dialog";
import { Button } from "@/components/ui/button";
import { DialogFooter } from "@/components/ui/dialog";
import { FormError } from "@/components/ui/form-error";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { newId } from "@/lib/ids";
import type { Jpeg } from "@/lib/jpeg";
import { refreshConversations } from "@/lib/talk/conversations";
import { preparePhoto, sendPhoto } from "@/lib/talk/photo";
import { MAX_MESSAGE_CHARS, problemOf, type TalkProblem } from "@/lib/talk/remote";

type Props = { file: File; conversation: string; onSent: () => void; onClose: () => void };

/** Shows the photo that is going to be sent and takes a few words with it. */
export function PhotoDialog({ file, conversation, onSent, onClose }: Props) {
  const t = useTranslations("talk");
  const td = useTranslations("diary");
  /** null = being made smaller. */
  const [ready, setReady] = useState<{ photo: Jpeg; url: string } | "bad" | null>(null);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<TalkProblem | null>(null);
  /** The same for every try, so that a lost answer does not send it twice. */
  const [id] = useState(newId);

  useEffect(() => {
    let url: string | null = null;
    let stopped = false;
    preparePhoto(file).then(
      (photo) => {
        if (stopped) return;
        url = URL.createObjectURL(photo.blob);
        setReady({ photo, url });
      },
      () => !stopped && setReady("bad"),
    );
    return () => {
      stopped = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, [file]);

  const photo = ready !== "bad" ? ready : null;
  async function send(e: React.FormEvent) {
    e.preventDefault();
    if (!photo || busy) return;
    setBusy(true);
    setProblem(null);
    try {
      await sendPhoto({ id, conversation, text, photo: photo.photo });
      void refreshConversations();
      onSent();
    } catch (e) {
      setProblem(problemOf(e));
      setBusy(false);
    }
  }

  return (
    <AppDialog open onClose={onClose} title={t("photoTitle")} hint={t("photoHint")} noFocus>
      <form className="grid min-w-0 gap-4 text-sm" onSubmit={send}>
        {photo && (
          // eslint-disable-next-line @next/next/no-img-element -- it is only in the memory of the page
          <img src={photo.url} alt={t("photo")} className="bg-muted max-h-72 w-full rounded-md object-contain" />
        )}
        {!ready && <p className="text-muted-foreground animate-pulse py-8 text-center">{t("photoLoading")}</p>}
        {ready === "bad" && <FormError>{t("photoBad")}</FormError>}
        <div className="grid gap-2">
          <Label htmlFor="photo-text">{t("comment")}</Label>
          <Textarea
            id="photo-text"
            rows={2}
            maxLength={MAX_MESSAGE_CHARS}
            value={text}
            onChange={(e) => setText(e.target.value)}
          />
        </div>
        {problem && <FormError>{t(`problem.${problem === "not_ready" ? "no_photos" : problem}`)}</FormError>}
        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose}>
            {td("cancel")}
          </Button>
          <Button type="submit" disabled={!photo || busy}>
            {t(busy ? "sending" : "send")}
          </Button>
        </DialogFooter>
      </form>
    </AppDialog>
  );
}
