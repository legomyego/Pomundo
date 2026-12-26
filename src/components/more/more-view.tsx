"use client";

import Link from "next/link";
import { useFormatter, useTranslations } from "next-intl";
import {
  Bell,
  Bot,
  CalendarDays,
  ChartColumn,
  ChevronRight,
  MailPlus,
  Scale,
  SunMoon,
  User,
  Users,
  Wallet,
} from "lucide-react";
import { SyncStatus } from "@/components/sync/sync-status";
import { Card } from "@/components/ui/card";
import { useAccountStatus } from "@/lib/account/status";
import { addDays, mondayOf } from "@/lib/dates";
import { DEFAULT_TARGETS } from "@/lib/nutrition";
import { useAppData } from "@/lib/store/store";
import { useUnread } from "@/lib/talk/conversations";
import { useToday } from "@/lib/use-today";

const GROUPS = [
  {
    key: "food",
    links: [
      { href: "/plan", key: "plan", icon: CalendarDays },
      { href: "/week", key: "week", icon: ChartColumn },
      { href: "/weight", key: "weight", icon: Scale },
      { href: "/spending", key: "spending", icon: Wallet },
      { href: "/chat", key: "chat", icon: Bot },
    ],
  },
  {
    key: "settings",
    links: [
      { href: "/profile", key: "profile", icon: User },
      { href: "/look", key: "look", icon: SunMoon },
      { href: "/reminders", key: "reminders", icon: Bell },
      { href: "/family", key: "family", icon: Users },
      { href: "/invites", key: "invites", icon: MailPlus },
    ],
  },
] as const;

/** Everything that has no place of its own in the bottom menu. */
export function MoreView() {
  const t = useTranslations("sections");
  const tn = useTranslations("nav");
  const td = useTranslations("diary");
  const tw = useTranslations("weight");
  const format = useFormatter();
  const data = useAppData();
  const admin = useAccountStatus(data?.ownerId ?? null)?.admin === true;

  const weight = data?.weights.reduce<(typeof data.weights)[number] | null>(
    (last, w) => (last && last.date > w.date ? last : w),
    null,
  );
  const today = useToday();
  const unread = useUnread();
  const weekEnd = addDays(mondayOf(today), 7);
  const planned = data?.planned.filter((p) => p.date >= today && p.date < weekEnd).length ?? 0;
  /** What is worth seeing without opening the section. */
  const values: Partial<Record<string, string>> = {
    plan: planned > 0 ? t("planned", { count: planned }) : undefined,
    weight: weight ? tw("kg", { kg: format.number(weight.kg, { maximumFractionDigits: 1 }) }) : undefined,
    profile: data
      ? `${format.number((data.profile.targets ?? DEFAULT_TARGETS).kcal, { maximumFractionDigits: 0 })} ${td("kcal")}`
      : undefined,
    family: unread > 0 ? t("unread", { count: unread }) : undefined,
  };

  return (
    <section className="space-y-4">
      <h1 className="text-2xl font-bold">{tn("more")}</h1>
      {GROUPS.map((group) => (
        <nav key={group.key} className="space-y-2" aria-labelledby={`more-${group.key}`}>
          <h2 id={`more-${group.key}`} className="text-muted-foreground px-1 text-sm font-medium">
            {t(`groups.${group.key}`)}
          </h2>
          <Card className="gap-0 py-1">
            <ul className="divide-y px-4">
              {group.links
                .filter(({ key }) => key !== "invites" || admin)
                .map(({ href, key, icon: Icon }) => (
                  <li key={key}>
                    {/* prefetch: see bottom-nav.tsx. */}
                    <Link href={href} prefetch className="flex min-h-13 items-center gap-3">
                      <Icon className="text-primary size-5 shrink-0" aria-hidden />
                      <span className="min-w-0 flex-1 truncate">{t(key)}</span>
                      {values[key] && (
                        <span className="text-muted-foreground shrink-0 text-sm tabular-nums">{values[key]}</span>
                      )}
                      <ChevronRight className="text-muted-foreground size-4 shrink-0" aria-hidden />
                    </Link>
                  </li>
                ))}
            </ul>
          </Card>
        </nav>
      ))}
      <SyncStatus className="text-center" />
    </section>
  );
}
