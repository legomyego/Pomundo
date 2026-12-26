"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import { BookOpen, CookingPot, Menu, Package, ShoppingCart } from "lucide-react";
import { isDue } from "@/lib/pantry/expiry";
import { useShopping } from "@/lib/shopping/use-shopping";
import { useAppData } from "@/lib/store/store";
import { useUnread } from "@/lib/talk/conversations";
import { useToday } from "@/lib/use-today";
import { cn } from "@/lib/utils";

const items = [
  { href: "/", key: "diary", icon: BookOpen },
  { href: "/recipes", key: "recipes", icon: CookingPot },
  { href: "/pantry", key: "pantry", icon: Package },
  { href: "/shopping", key: "shopping", icon: ShoppingCart },
  { href: "/more", key: "more", icon: Menu },
] as const;

/** The section of the menu a page belongs to: everything without a tab of its own is opened from "More". */
function sectionOf(pathname: string): string {
  if (pathname === "/") return "/";
  return items.find(({ href }) => href !== "/" && pathname.startsWith(href))?.href ?? "/more";
}

function Badge({ className, children }: { className: string; children: ReactNode }) {
  return (
    <span
      className={cn(
        "absolute -top-0.5 left-7.5 min-w-5 rounded-full px-1 text-center text-xs leading-5 font-semibold tabular-nums",
        className,
      )}
    >
      {children}
    </span>
  );
}

export function BottomNav() {
  const t = useTranslations("nav");
  const ts = useTranslations("sections");
  const section = sectionOf(usePathname());
  const data = useAppData();
  const today = useToday();
  const unread = useUnread();
  const toBuy = useShopping(data).lines.length;
  const due = data?.pantry.filter((i) => isDue(i, today)).length ?? 0;

  return (
    <nav className="bg-card fixed inset-x-0 bottom-0 z-10 border-t pb-[env(safe-area-inset-bottom)]">
      <ul className="mx-auto grid max-w-md grid-cols-5">
        {items.map(({ href, key, icon: Icon }) => {
          const active = href === section;
          return (
            <li key={key}>
              <Link
                href={href}
                // Every page is dynamic (the language is in a cookie): without this each tap waits for the server.
                prefetch
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex flex-col items-center gap-0.5 pt-1.5 pb-2 text-xs",
                  active ? "text-primary font-semibold" : "text-muted-foreground",
                )}
              >
                <span
                  className={cn("relative grid h-8 w-14 place-items-center rounded-full", active && "bg-secondary")}
                >
                  <Icon className="size-5" aria-hidden />
                  {key === "shopping" && toBuy > 0 && (
                    <Badge className="bg-primary text-primary-foreground">{toBuy}</Badge>
                  )}
                  {key === "more" && unread > 0 && (
                    <Badge className="bg-primary text-primary-foreground">
                      <span aria-hidden>{unread}</span>
                      <span className="sr-only">{ts("unread", { count: unread })}</span>
                    </Badge>
                  )}
                  {key === "pantry" && due > 0 && (
                    <Badge className="bg-destructive text-destructive-foreground">
                      <span aria-hidden>{due}</span>
                      <span className="sr-only">{t("due", { n: due })}</span>
                    </Badge>
                  )}
                </span>
                {t(key)}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
