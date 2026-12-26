"use client";

import { useTranslations } from "next-intl";
import { MoreVertical, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

/** What can be done with a message. */
export function ActionsMenu({ children }: { children: React.ReactNode }) {
  const t = useTranslations("talk");
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" className="-mr-1 size-8" aria-label={t("actions")}>
          <MoreVertical />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">{children}</DropdownMenuContent>
    </DropdownMenu>
  );
}

export function DeleteItem({ onDelete }: { onDelete: () => void }) {
  const t = useTranslations("talk");
  return (
    <DropdownMenuItem variant="destructive" onSelect={onDelete}>
      <Trash2 />
      {t("delete")}
    </DropdownMenuItem>
  );
}
