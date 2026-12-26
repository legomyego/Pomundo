"use client";

import { useRef, useState } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import {
  ArrowDown,
  ArrowUp,
  BookmarkPlus,
  CalendarPlus,
  Check,
  CookingPot,
  Copy,
  CopyCheck,
  GripVertical,
  MoreVertical,
  Pencil,
  Plus,
  ScanBarcode,
  Send,
  Trash2,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { RowMenu } from "@/components/ui/row-menu";
import { useMacroLine } from "@/components/diary/macro-line";
import type { DiaryEntry } from "@/lib/diary/types";
import { sumMacros } from "@/lib/nutrition";
import { cn } from "@/lib/utils";

type Props = {
  id: string;
  name: string;
  entries: DiaryEntry[];
  isFirst: boolean;
  isLast: boolean;
  editing: boolean;
  onStartEdit: () => void;
  onEndEdit: () => void;
  onRename: (name: string) => void;
  onMoveUp: () => void;
  onMoveDown: () => void;
  onDelete: () => void;
  onAddEntry: () => void;
  onScan: () => void;
  onCopy: () => void;
  /** Missing when today is the day shown. */
  onCopyToToday?: (entries: DiaryEntry[]) => void;
  /** Food of other days for this meal. */
  onFromDay: () => void;
  onTemplates: () => void;
  /** null = there are no products to make a recipe of. */
  onSaveRecipe: (() => void) | null;
  /** Shown in an empty meal: ways to fill it with one tap. */
  quickAdd?: React.ReactNode;
  /** The plan for this meal that is not eaten yet. */
  planned?: React.ReactNode;
  onEditEntry: (entry: DiaryEntry) => void;
  onCopyEntry: (entry: DiaryEntry) => void;
  onDeleteEntry: (id: string) => void;
  /** null = there is nobody to offer food to. */
  onOffer: ((entries: DiaryEntry[]) => void) | null;
  /** What has just been done with this meal, and a way to take it back. */
  notice?: React.ReactNode;
};

export function MealCard(props: Props) {
  const { id, name, entries, isFirst, isLast, editing } = props;
  const t = useTranslations("diary");
  const tc = useTranslations("copy");
  const te = useTranslations("editEntry");
  const tt = useTranslations("templates");
  const tf = useTranslations("food");
  const tfd = useTranslations("fromDay");
  const format = useFormatter();
  const line = useMacroLine();
  const to = useTranslations("talk");
  const { onCopyToToday, onOffer } = props;
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({
    id,
  });
  const [draft, setDraft] = useState(name);
  // Radix returns focus to the menu button on close; skip that when the rename input should get focus.
  const skipFocusReturn = useRef(false);

  const n = (v: number) => format.number(v, { maximumFractionDigits: 0 });

  function save() {
    if (draft.trim()) props.onRename(draft);
    props.onEndEdit();
  }

  return (
    <Card
      ref={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      className={cn("gap-2 py-3", isDragging && "relative z-10 opacity-90 shadow-lg")}
    >
      <CardHeader className="gap-0 pr-2 pl-1">
        <button
          ref={setActivatorNodeRef}
          type="button"
          className="text-muted-foreground hover:text-foreground cursor-grab touch-none rounded p-2 active:cursor-grabbing"
          aria-label={t("dragHandle")}
          {...attributes}
          {...listeners}
        >
          <GripVertical className="size-4" />
        </button>

        {editing ? (
          <form
            className="flex flex-1 items-center gap-1"
            onSubmit={(e) => {
              e.preventDefault();
              save();
            }}
          >
            <Input
              autoFocus
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Escape") props.onEndEdit();
              }}
              onFocus={(e) => e.currentTarget.select()}
              aria-label={t("mealName")}
            />
            <Button type="submit" variant="ghost" size="icon" aria-label={t("save")}>
              <Check />
            </Button>
            <Button type="button" variant="ghost" size="icon" aria-label={t("cancel")} onClick={props.onEndEdit}>
              <X />
            </Button>
          </form>
        ) : (
          <>
            <div className="min-w-0 flex-1">
              <CardTitle className="truncate leading-tight">{name}</CardTitle>
              {entries.length > 0 && (
                <p className="text-muted-foreground truncate text-xs tabular-nums">{line(sumMacros(entries))}</p>
              )}
            </div>
            <Button variant="ghost" size="icon" aria-label={t("scan")} onClick={props.onScan}>
              <ScanBarcode className="size-5" />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              className="text-primary"
              aria-label={t("addTo", { meal: name })}
              onClick={props.onAddEntry}
            >
              <Plus className="size-5" />
            </Button>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="icon" aria-label={t("mealActions")}>
                  <MoreVertical />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent
                align="end"
                onCloseAutoFocus={(e) => {
                  if (skipFocusReturn.current) {
                    e.preventDefault();
                    skipFocusReturn.current = false;
                  }
                }}
              >
                <DropdownMenuItem
                  onSelect={() => {
                    skipFocusReturn.current = true;
                    setDraft(name);
                    props.onStartEdit();
                  }}
                >
                  <Pencil />
                  {t("rename")}
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={props.onFromDay}>
                  <CalendarPlus />
                  {tfd("open")}
                </DropdownMenuItem>
                {onCopyToToday && (
                  <DropdownMenuItem disabled={entries.length === 0} onSelect={() => onCopyToToday(entries)}>
                    <CopyCheck />
                    {tc("toToday")}
                  </DropdownMenuItem>
                )}
                <DropdownMenuItem disabled={entries.length === 0} onSelect={props.onCopy}>
                  <Copy />
                  {tc("wholeMeal")}
                </DropdownMenuItem>
                {onOffer && (
                  <DropdownMenuItem disabled={entries.length === 0} onSelect={() => onOffer(entries)}>
                    <Send />
                    {to("offer")}
                  </DropdownMenuItem>
                )}
                <DropdownMenuItem disabled={!props.onSaveRecipe} onSelect={() => props.onSaveRecipe?.()}>
                  <CookingPot />
                  {t("saveRecipe")}
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={props.onTemplates}>
                  <BookmarkPlus />
                  {tt("open")}
                </DropdownMenuItem>
                <DropdownMenuItem disabled={isFirst} onSelect={props.onMoveUp}>
                  <ArrowUp />
                  {t("moveUp")}
                </DropdownMenuItem>
                <DropdownMenuItem disabled={isLast} onSelect={props.onMoveDown}>
                  <ArrowDown />
                  {t("moveDown")}
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem variant="destructive" onSelect={props.onDelete}>
                  <Trash2 />
                  {t("deleteMeal")}
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </>
        )}
      </CardHeader>

      <CardContent>
        {props.notice}
        {entries.length === 0 ? (
          <div className="space-y-2">
            <p className="text-muted-foreground text-sm">{t("empty")}</p>
            {props.quickAdd}
          </div>
        ) : (
          <ul className="divide-y">
            {entries.map((e) => (
              <li key={e.id}>
                <RowMenu
                  items={
                    <>
                      <DropdownMenuItem onSelect={() => props.onEditEntry(e)}>
                        <Pencil />
                        {te(e.grams ? "amount" : "totals")}
                      </DropdownMenuItem>
                      {onCopyToToday && (
                        <DropdownMenuItem onSelect={() => onCopyToToday([e])}>
                          <CopyCheck />
                          {tc("toToday")}
                        </DropdownMenuItem>
                      )}
                      <DropdownMenuItem onSelect={() => props.onCopyEntry(e)}>
                        <Copy />
                        {tc("entry")}
                      </DropdownMenuItem>
                      {onOffer && (
                        <DropdownMenuItem onSelect={() => onOffer([e])}>
                          <Send />
                          {to("offer")}
                        </DropdownMenuItem>
                      )}
                      <DropdownMenuItem variant="destructive" onSelect={() => props.onDeleteEntry(e.id)}>
                        <Trash2 />
                        {t("deleteEntry")}
                      </DropdownMenuItem>
                    </>
                  }
                >
                  <span className="min-w-0 flex-1">
                    <span className="line-clamp-2 break-words">{e.note ?? t("quickEntry")}</span>
                    <span className="text-muted-foreground block text-xs tabular-nums">
                      {e.grams !== undefined &&
                        `${n(e.grams)} ${t("grams")}${e.state ? ` (${tf(`stateWeight.${e.state}`)})` : ""} · `}
                      {t("macros", { protein: n(e.protein), fat: n(e.fat), carbs: n(e.carbs) })}
                    </span>
                  </span>
                  <span className="shrink-0 tabular-nums">
                    <span className="font-semibold">{n(e.kcal)}</span>{" "}
                    <span className="text-muted-foreground text-xs">{t("kcal")}</span>
                  </span>
                </RowMenu>
              </li>
            ))}
          </ul>
        )}
        {props.planned}
      </CardContent>
    </Card>
  );
}
