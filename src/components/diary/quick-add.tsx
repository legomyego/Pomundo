"use client";

import { useFormatter, useTranslations } from "next-intl";
import { BookmarkPlus, CalendarPlus, Repeat2 } from "lucide-react";
import { Notice } from "@/components/layout/notice";
import { Button } from "@/components/ui/button";
import type { DiaryEntry } from "@/lib/diary/types";
import { sumMacros } from "@/lib/nutrition";

/** Says what was done and offers to take it back. */
export function UndoNotice({ text, onUndo }: { text: string; onUndo: () => void }) {
  const tt = useTranslations("templates");
  return (
    <Notice
      className="mb-2"
      action={
        <Button variant="outline" size="sm" onClick={onUndo}>
          {tt("undo")}
        </Button>
      }
    >
      {text}
    </Notice>
  );
}

type QuickAddProps = {
  /** The same meal the day before. */
  before: DiaryEntry[];
  hasOtherDays: boolean;
  hasTemplates: boolean;
  onFromDay: () => void;
  onSame: (items: DiaryEntry[]) => void;
  onTemplates: () => void;
};

/** One-tap ways to fill an empty meal. */
export function QuickAdd({ before, hasOtherDays, hasTemplates, onSame, onFromDay, onTemplates }: QuickAddProps) {
  const t = useTranslations("diary");
  const tt = useTranslations("templates");
  const tf = useTranslations("fromDay");
  const format = useFormatter();
  if (!hasOtherDays && !hasTemplates) return null;
  return (
    <div className="flex flex-wrap gap-2">
      {before.length > 0 && (
        <Button variant="outline" size="sm" onClick={() => onSame(before)}>
          <Repeat2 />
          {tt("same")}, {format.number(sumMacros(before).kcal, { maximumFractionDigits: 0 })} {t("kcal")}
        </Button>
      )}
      {hasOtherDays && (
        <Button variant="outline" size="sm" onClick={onFromDay}>
          <CalendarPlus />
          {tf("open")}
        </Button>
      )}
      {hasTemplates && (
        <Button variant="outline" size="sm" onClick={onTemplates}>
          <BookmarkPlus />
          {tt("choose")}
        </Button>
      )}
    </div>
  );
}
