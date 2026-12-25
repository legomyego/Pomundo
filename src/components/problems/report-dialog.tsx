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
import { Textarea } from "@/components/ui/textarea";
import { useDraft } from "@/lib/drafts";
import { MAX_MESSAGE_CHARS, reportMessage } from "@/lib/problems/report";

/** The button "Сообщить о проблеме" with its form. */
export function ReportDialog({ className }: { className?: string }) {
  const t = useTranslations("problems");
  const [open, setOpen] = useState(false);
  const { value: text, set: setText } = useDraft("problem", "");
  const [state, setState] = useState<"writing" | "sending" | "sent" | "waiting">("writing");
  const done = state === "sent" || state === "waiting";

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setState("sending");
    setState(await reportMessage(text));
    setText("");
  }

  function handleOpen(next: boolean) {
    if (next && done) setState("writing");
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
            <Textarea
              rows={5}
              required
              aria-label={t("text")}
              placeholder={t("placeholder")}
              maxLength={MAX_MESSAGE_CHARS}
              value={text}
              onChange={(e) => setText(e.target.value)}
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
