"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { CalendarDays, ChartColumn, MessageCircle, Scale, Wallet } from "lucide-react";
import { Button } from "@/components/ui/button";

const LINKS = [
  { href: "/weight", key: "weight", icon: Scale },
  { href: "/week", key: "week", icon: ChartColumn },
  { href: "/plan", key: "plan", icon: CalendarDays },
  { href: "/spending", key: "spending", icon: Wallet },
  { href: "/chat", key: "chat", icon: MessageCircle },
] as const;

/** Pages around the diary that have no place in the bottom menu. */
export function SectionLinks() {
  const t = useTranslations("sections");
  return (
    <nav className="grid grid-cols-5 gap-2" aria-label={t("label")}>
      {LINKS.map(({ href, key, icon: Icon }) => (
        <Button key={key} asChild variant="outline" className="h-auto flex-col gap-1 px-1 py-2 text-center text-xs whitespace-normal">
          <Link href={href}>
            <Icon className="size-5" />
            {t(key)}
          </Link>
        </Button>
      ))}
    </nav>
  );
}
