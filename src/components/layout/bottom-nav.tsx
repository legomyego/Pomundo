"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import { BookOpen, CookingPot, Package, ShoppingCart, User } from "lucide-react";
import { useShopping } from "@/lib/shopping/use-shopping";
import { useAppData } from "@/lib/store/store";
import { cn } from "@/lib/utils";

const items = [
  { href: "/", key: "diary", icon: BookOpen },
  { href: "/recipes", key: "recipes", icon: CookingPot },
  { href: "/pantry", key: "pantry", icon: Package },
  { href: "/shopping", key: "shopping", icon: ShoppingCart },
  { href: "/profile", key: "profile", icon: User },
] as const;

export function BottomNav() {
  const t = useTranslations("nav");
  const pathname = usePathname();
  const data = useAppData();
  const toBuy = useShopping(data).lines.length;

  return (
    <nav className="bg-background/95 fixed inset-x-0 bottom-0 z-10 border-t pb-[env(safe-area-inset-bottom)] backdrop-blur">
      <ul className="mx-auto grid max-w-md grid-cols-5">
        {items.map(({ href, key, icon: Icon }) => {
          const active = href === "/" ? pathname === "/" : pathname.startsWith(href);
          return (
            <li key={key}>
              <Link
                href={href}
                className={cn(
                  "flex flex-col items-center gap-1 py-2 text-xs",
                  active ? "text-primary font-medium" : "text-muted-foreground",
                )}
              >
                <span className="relative">
                  <Icon className="size-5" aria-hidden />
                  {key === "shopping" && toBuy > 0 && (
                    <span className="bg-primary text-primary-foreground absolute -top-1.5 left-3 min-w-4 rounded-full px-1 text-center text-[10px] leading-4 tabular-nums">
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
