"use client";

import { useTranslations } from "next-intl";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

type Props = {
  open: boolean;
  onClose: () => void;
  title: React.ReactNode;
  /** Without it the content has a DialogDescription of its own. */
  hint?: React.ReactNode;
  /** The hint is for screen readers only. */
  hintHidden?: boolean;
  /** "top" for windows whose height changes while they are used, such as a search. */
  placement?: "center" | "top";
  /** Leaves the first field alone: on a phone a focused field opens the keyboard over the window. */
  noFocus?: boolean;
  children: React.ReactNode;
};

/** A window with a title and a cross. */
export function AppDialog({ open, onClose, title, hint, hintHidden, placement, noFocus, children }: Props) {
  const t = useTranslations("diary");
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        closeLabel={t("close")}
        placement={placement}
        onOpenAutoFocus={noFocus ? (e) => e.preventDefault() : undefined}
      >
        <DialogHeader>
          <DialogTitle className="pr-6 leading-tight break-words">{title}</DialogTitle>
          {hint && <DialogDescription className={cn(hintHidden && "sr-only")}>{hint}</DialogDescription>}
        </DialogHeader>
        {children}
      </DialogContent>
    </Dialog>
  );
}
