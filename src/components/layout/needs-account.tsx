"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";

/** Shown in a section that is empty until the user signs in. */
export function NeedsAccount() {
  const t = useTranslations("sections");
  return (
    <p className="text-muted-foreground text-sm">
      {t.rich("needsAccount", {
        link: (chunks) => (
          <Link href="/profile" prefetch className="text-primary underline underline-offset-4">
            {chunks}
          </Link>
        ),
      })}
    </p>
  );
}
