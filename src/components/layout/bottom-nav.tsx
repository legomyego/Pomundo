"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import { BookOpen, CookingPot, Menu, Package, ShoppingCart } from "lucide-react";
import { useShopping } from "@/lib/shopping/use-shopping";
import { useAppData } from "@/lib/store/store";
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

export function BottomNav() {
  const t = useTranslations("nav");
  const section = sectionOf(usePathname());
  const data = useAppData();
  const toBuy = useShopping(data).lines.length;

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
                    <span className="bg-primary text-primary-foreground absolute -top-0.5 left-7.5 min-w-5 rounded-full px-1 text-center text-xs leading-5 font-semibold tabular-nums">
                      {toBuy}
                    </span>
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
