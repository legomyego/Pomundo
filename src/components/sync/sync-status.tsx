"use client";

import { useEffect } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { requestSync, useSyncStatus } from "@/lib/store/sync";
import { cn } from "@/lib/utils";

/** Where the data is right now: saved, being saved, or only in this browser. */
export function SyncStatus({ className }: { className?: string }) {
  const t = useTranslations("sync");
  const status = useSyncStatus();
  // Shown right after sign-in, which does not reload the page.
  useEffect(() => void requestSync(), []);

  return (
    <p
      role="status"
      className={cn("text-xs", status === "error" || status === "refused" ? "text-destructive" : "text-muted-foreground", className)}
    >
      {status === "signed_out"
        ? t.rich("signed_out", {
            link: (chunks) => (
              <Link href="/profile" className="text-primary underline underline-offset-4">
                {chunks}
              </Link>
            ),
          })
        : t(status)}
    </p>
  );
}
