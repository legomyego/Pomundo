"use client";

import { useFormatter, useTranslations } from "next-intl";
import type { AiProblem, AiStatus, AiUsage } from "@/lib/ai/types";
import { cn } from "@/lib/utils";

/** The next midnight in UTC, when new requests come. */
function resetTime(usage: AiUsage | null): Date {
  if (usage) return new Date(usage.resetsAt);
  const now = new Date();
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1));
}

/** Words for what went wrong. */
export function useAiProblem(): (problem: AiProblem | "offline", usage: AiUsage | null) => string {
  const t = useTranslations("ai");
  const format = useFormatter();
  return (problem, usage) =>
    t(`problems.${problem}`, {
      limit: usage?.limit ?? 0,
      time: format.dateTime(resetTime(usage), { hour: "2-digit", minute: "2-digit" }),
      file: "20261224150000_ai.sql",
    });
}

/** "Осталось 14 из 20", or whose AI answers. */
export function AiLeft({ status, className }: { status: AiStatus; className?: string }) {
  const t = useTranslations("ai");
  const text = status.own
    ? t("ownInUse", { provider: t(`providers.${status.own.provider}`) })
    : status.usage && t("left", { left: status.usage.left, limit: status.usage.limit });
  return text ? <p className={cn("text-muted-foreground text-xs tabular-nums", className)}>{text}</p> : null;
}
