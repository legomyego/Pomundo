"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { loadDraft, removeDraft, saveDraft } from "@/lib/drafts";
import { MAX_MESSAGE_CHARS, reportMessage } from "@/lib/problems/report";

const DRAFT = "problem";

/** The button "Сообщить о проблеме" with its form. */
export function ReportDialog({ className }: { className?: string }) {
  const t = useTranslations("problems");
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [state, setState] = useState<"writing" | "sending" | "sent" | "waiting">("writing");
  const done = state === "sent" || state === "waiting";

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setState("sending");
    setState(await reportMessage(text));
    edit("");
  }

  function edit(next: string) {
    setText(next);
    if (next) saveDraft(DRAFT, next);
    else removeDraft(DRAFT);
  }

  function handleOpen(next: boolean) {
    if (next && done) setState("writing");
    if (next && !text) setText(loadDraft<string>(DRAFT) ?? "");
    setOpen(next);
  }

  return (
    <Dialog open={open} onOpenChange={handleOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" className={className}>
          {t("report")}
        </Button>
      </DialogTrigger>
      <DialogContent closeLabel={t("close")}>
        <DialogHeader>
          <DialogTitle>{t("report")}</DialogTitle>
          <DialogDescription role={done ? "status" : undefined}>{t(done ? state : "hint")}</DialogDescription>
        </DialogHeader>
        {done ? (
          <DialogFooter>
            <Button onClick={() => setOpen(false)}>{t("close")}</Button>
          </DialogFooter>
        ) : (
          <form onSubmit={handleSubmit} className="grid gap-4">
            <textarea
              rows={5}
              required
              aria-label={t("text")}
              placeholder={t("placeholder")}
              maxLength={MAX_MESSAGE_CHARS}
              value={text}
              onChange={(e) => edit(e.target.value)}
              className="border-input focus-visible:border-ring focus-visible:ring-ring/50 w-full rounded-md border bg-transparent px-3 py-2 text-base shadow-xs outline-none focus-visible:ring-[3px] md:text-sm"
            />
            <DialogFooter>
              <Button type="submit" disabled={state === "sending" || text.trim() === ""}>
                {t("send")}
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
