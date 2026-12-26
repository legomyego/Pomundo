"use client";

import Link from "next/link";
import { useFormatter, useTranslations } from "next-intl";
import { ChevronRight } from "lucide-react";
import { useConversationName } from "@/components/talk/conversation-name";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { toDateKey } from "@/lib/dates";
import { shortName } from "@/lib/household/types";
import { useAppData } from "@/lib/store/store";
import { useConversations } from "@/lib/talk/conversations";
import type { Conversation } from "@/lib/talk/remote";
import { useToday } from "@/lib/use-today";

export const conversationPath = (id: string) => `/family/chat?c=${encodeURIComponent(id)}`;

/** Everybody the user can write to, with the last message of each. */
export function ConversationList() {
  const t = useTranslations("talk");
  const format = useFormatter();
  const nameOf = useConversationName();
  const ownerId = useAppData()?.ownerId;
  const today = useToday();
  const conversations = useConversations();
  if (conversations.length === 0) return null;

  function preview({ last, person, people }: Conversation) {
    if (!last) return t("nothingYet");
    const author = [person, ...people].find((p) => p?.id === last.authorId);
    const name = last.authorId === ownerId ? t("me") : shortName(author?.name ?? null);
    const text = last.offer
      ? t("previewOffer", { name: last.offer })
      : [last.photo && t("previewPhoto"), last.text].filter(Boolean).join(", ");
    return name ? `${name}: ${text}` : text;
  }
  const time = (at: string) => {
    const date = new Date(at);
    return toDateKey(date) === today
      ? format.dateTime(date, { hour: "2-digit", minute: "2-digit" })
      : format.dateTime(date, { day: "numeric", month: "short" });
  };

  return (
    <Card className="gap-2">
      <CardHeader>
        <CardTitle>{t("title")}</CardTitle>
      </CardHeader>
      <CardContent>
        <ul className="divide-y">
          {conversations.map((c) => {
            const { title, hint } = nameOf(c);
            return (
              <li key={c.id}>
                <Link href={conversationPath(c.id)} prefetch className="flex min-h-14 items-center gap-3 py-2 text-sm">
                  <span className="min-w-0 flex-1">
                    <span className="flex items-baseline gap-2">
                      <span className="min-w-0 flex-1 truncate">
                        <span className="font-medium">{title}</span>
                        <span className="text-muted-foreground"> · {hint}</span>
                      </span>
                      {c.last && <span className="text-muted-foreground shrink-0 text-xs">{time(c.last.at)}</span>}
                    </span>
                    <span className="text-muted-foreground line-clamp-1 break-all">{preview(c)}</span>
                  </span>
                  {c.unread > 0 && (
                    <span className="bg-primary text-primary-foreground min-w-5 rounded-full px-1 text-center text-xs leading-5 font-semibold tabular-nums">
                      {c.unread}
                      <span className="sr-only"> {t("unreadLabel")}</span>
                    </span>
                  )}
                  <ChevronRight className="text-muted-foreground size-4 shrink-0" aria-hidden />
                </Link>
              </li>
            );
          })}
        </ul>
        <p className="text-muted-foreground mt-2 text-xs">
          {t.rich("notifications", {
            link: (chunks) => (
              <Link href="/reminders" prefetch className="text-primary underline underline-offset-4">
                {chunks}
              </Link>
            ),
          })}
        </p>
      </CardContent>
    </Card>
  );
}
