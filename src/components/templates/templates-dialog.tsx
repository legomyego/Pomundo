"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Trash2 } from "lucide-react";
import { useMacroLine } from "@/components/diary/macro-line";
import { NeedsDatabase } from "@/components/layout/needs-database";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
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
  onClose: () => void;
};

export function TemplatesDialog({ data, place, onAdd, onClose }: Props) {
  const t = useTranslations("templates");
  const td = useTranslations("diary");
  return (
    <Dialog open={place !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        closeLabel={td("close")}
        className="max-h-[calc(100dvh-2rem)] overflow-y-auto"
        onOpenAutoFocus={(e) => e.preventDefault()}
      >
        <DialogHeader>
          <DialogTitle className="pr-6 leading-tight">{place?.title}</DialogTitle>
          <DialogDescription>{t(place?.kind === "day" ? "hintDay" : "hintMeal")}</DialogDescription>
        </DialogHeader>
        {place &&
          (canExtend(data) ? (
            <Templates data={data} place={place} onAdd={onAdd} />
          ) : (
            <NeedsDatabase extended={data.extended} />
          ))}
      </DialogContent>
    </Dialog>
  );
}

function Templates({ data, place, onAdd }: { data: AppData; place: TemplatePlace; onAdd: Props["onAdd"] }) {
  const t = useTranslations("templates");
  const td = useTranslations("diary");
  const line = useMacroLine();
  const [name, setName] = useState("");
  /** The template that is asked about before it is deleted. */
  const [deleting, setDeleting] = useState<string | null>(null);
  const templates = data.templates
    .filter((x) => x.kind === place.kind)
    .sort((a, b) => a.name.localeCompare(b.name));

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
                <Button
                  variant="ghost"
                  size="icon"
                  className="size-8"
                  aria-label={t("delete", { name: x.name })}
                  onClick={() => setDeleting(x.id)}
                >
                  <Trash2 />
                </Button>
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
