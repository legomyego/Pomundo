"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { MoreVertical, Send, Trash2 } from "lucide-react";
import { useMacroLine } from "@/components/diary/macro-line";
import { AppDialog } from "@/components/layout/app-dialog";
import { NeedsDatabase } from "@/components/layout/needs-database";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import type { DiaryEntry } from "@/lib/diary/types";
import { sumMacros } from "@/lib/nutrition";
import { canExtend, type AppData } from "@/lib/store/data";
import { templateActions } from "@/lib/templates/actions";
import type { MealTemplate, TemplateItem } from "@/lib/templates/types";

/** Where the templates were opened: for one meal or for the whole day. */
export type TemplatePlace = {
  kind: MealTemplate["kind"];
  title: string;
  /** What is there now and can be saved as a template. */
  entries: DiaryEntry[];
};

type Props = {
  data: AppData;
  place: TemplatePlace | null;
  onAdd: (items: TemplateItem[], name: string) => void;
  /** null = there is nobody to offer food to. */
  onOffer: ((items: TemplateItem[], name: string) => void) | null;
  onClose: () => void;
};

export function TemplatesDialog({ data, place, onClose, ...actions }: Props) {
  const t = useTranslations("templates");
  return (
    <AppDialog
      open={place !== null}
      onClose={onClose}
      title={place?.title}
      hint={t(place?.kind === "day" ? "hintDay" : "hintMeal")}
      noFocus
    >
      {place &&
        (canExtend(data) ? (
          <Templates data={data} place={place} {...actions} />
        ) : (
          <NeedsDatabase known={data.extended !== null} />
        ))}
    </AppDialog>
  );
}

type ListProps = Pick<Props, "data" | "onAdd" | "onOffer"> & { place: TemplatePlace };

function Templates({ data, place, onAdd, onOffer }: ListProps) {
  const t = useTranslations("templates");
  const td = useTranslations("diary");
  const to = useTranslations("talk");
  const line = useMacroLine();
  const [name, setName] = useState("");
  /** The template that is asked about before it is deleted. */
  const [deleting, setDeleting] = useState<string | null>(null);
  const templates = data.templates.filter((x) => x.kind === place.kind).sort((a, b) => a.name.localeCompare(b.name));

  return (
    <div className="grid min-w-0 gap-4">
      {templates.length === 0 ? (
        <p className="text-sm">{t("empty")}</p>
      ) : (
        <ul className="divide-y">
          {templates.map((x) => (
            <li key={x.id} className="grid gap-2 py-2 text-sm">
              <div className="flex items-center gap-2">
                <div className="min-w-0 flex-1">
                  <p className="font-medium break-words">{x.name}</p>
                  <p className="text-muted-foreground text-xs tabular-nums">{line(sumMacros(x.items))}</p>
                  <p className="text-muted-foreground line-clamp-2 text-xs break-words">
                    {x.items.map((i) => i.note ?? td("quickEntry")).join(", ")}
                  </p>
                </div>
                <Button size="sm" onClick={() => onAdd(x.items, x.name)} aria-label={t("addNamed", { name: x.name })}>
                  {td("add")}
                </Button>
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button variant="ghost" size="icon" className="size-8" aria-label={t("actions", { name: x.name })}>
                      <MoreVertical />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    {onOffer && (
                      <DropdownMenuItem onSelect={() => onOffer(x.items, x.name)}>
                        <Send />
                        {to("offer")}
                      </DropdownMenuItem>
                    )}
                    <DropdownMenuItem variant="destructive" onSelect={() => setDeleting(x.id)}>
                      <Trash2 />
                      {td("delete")}
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>
              {deleting === x.id && (
                <div className="flex items-center justify-between gap-2">
                  <span>{t("deleteQuestion")}</span>
                  <span className="flex gap-2">
                    <Button variant="outline" size="sm" onClick={() => setDeleting(null)}>
                      {td("cancel")}
                    </Button>
                    <Button variant="destructive" size="sm" onClick={() => templateActions.delete(x.id)}>
                      {td("delete")}
                    </Button>
                  </span>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}

      {place.entries.length > 0 && (
        <form
          className="grid gap-2 border-t pt-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (!name.trim()) return;
            templateActions.save(place.kind, name, place.entries);
            setName("");
          }}
        >
          <p className="text-sm font-medium">{t(place.kind === "day" ? "saveDay" : "saveMeal")}</p>
          <p className="text-muted-foreground text-xs tabular-nums">{line(sumMacros(place.entries))}</p>
          <div className="flex gap-2">
            <Input
              aria-label={t("name")}
              placeholder={t("name")}
              autoComplete="off"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
            <Button type="submit" variant="outline" disabled={!name.trim()}>
              {td("save")}
            </Button>
          </div>
        </form>
      )}
    </div>
  );
}
