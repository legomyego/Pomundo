"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { ChevronLeft } from "lucide-react";
import { Button } from "@/components/ui/button";

type Props = { title: string; back?: string; children?: ReactNode };

/** Title of a page that is opened from "More" or from a section of it, with the way back. */
export function SectionHeader({ title, back = "/more", children }: Props) {
  const t = useTranslations("sections");
  return (
    <header className="flex items-center gap-1">
      <Button asChild variant="ghost" size="icon" className="-ml-2">
        <Link href={back} prefetch aria-label={t("back")}>
          <ChevronLeft />
        </Link>
      </Button>
      <h1 className="min-w-0 flex-1 text-2xl leading-tight font-bold break-words">{title}</h1>
      {children}
    </header>
  );
}
