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
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { deleteAccount } from "@/lib/account/leave";

type Props = { userId: string; open: boolean; onOpenChange: (open: boolean) => void };

/** A word has to be typed: this cannot be undone, and there is no copy. */
export function DeleteAccountDialog({ userId, open, onOpenChange }: Props) {
  const t = useTranslations("account");
  const [word, setWord] = useState("");
  const [state, setState] = useState<"idle" | "busy" | "failed">("idle");
  const matches = word.trim().toLowerCase() === t("deleteWord").toLowerCase();

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle className="leading-tight">{t("deleteTitle")}</DialogTitle>
          <DialogDescription>{t("deleteText")}</DialogDescription>
        </DialogHeader>
        <form
          className="grid gap-4"
          onSubmit={async (e) => {
            e.preventDefault();
            if (!matches) return;
            setState("busy");
            try {
              await deleteAccount(userId);
            } catch (e) {
              console.error("Deleting the account failed:", e);
              setState("failed");
            }
          }}
        >
          <div className="grid gap-2">
            <Label htmlFor="delete-word">{t("deleteLabel", { word: t("deleteWord") })}</Label>
            <Input
              id="delete-word"
              value={word}
              onChange={(e) => setWord(e.target.value)}
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
            />
          </div>
          {state === "failed" && (
            <p role="alert" className="text-destructive text-sm">
              {t("deleteFailed")}
            </p>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              {t("cancel")}
            </Button>
            <Button type="submit" variant="destructive" disabled={!matches || state === "busy"}>
              {t("delete")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
