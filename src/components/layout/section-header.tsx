"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { ChevronLeft } from "lucide-react";
import { Button } from "@/components/ui/button";

/** Title of a page that is opened from the diary, with the way back. */
export function SectionHeader({ title, children }: { title: string; children?: ReactNode }) {
  const t = useTranslations("sections");
  return (
    <header className="flex items-center gap-1">
      <Button asChild variant="ghost" size="icon" className="-ml-2">
        <Link href="/" aria-label={t("back")}>
          <ChevronLeft />
        </Link>
      </Button>
      <h1 className="min-w-0 flex-1 text-2xl font-semibold">{title}</h1>
      {children}
    </header>
  );
}
