"use client";

import { useFormatter, useTranslations } from "next-intl";
import { shortName } from "@/lib/household/types";
import { useAppData } from "@/lib/store/store";
import type { Conversation } from "@/lib/talk/remote";

/** What a conversation is called, and who is in it. */
export function useConversationName(): (c: Conversation) => { title: string; hint: string } {
  const t = useTranslations("talk");
  const th = useTranslations("household");
  const format = useFormatter();
  const ownerId = useAppData()?.ownerId;
  return ({ kind, person, people }) => {
    if (kind !== "family") return { title: shortName(person?.name ?? null) ?? th("noName"), hint: t(`kinds.${kind}`) };
    const others = people.filter((p) => p.id !== ownerId).map((p) => shortName(p.name) ?? th("noName"));
    return { title: th("title"), hint: format.list([...others, t("you")]) };
  };
}
