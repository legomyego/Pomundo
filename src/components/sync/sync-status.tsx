"use client";

import { useEffect } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { requestSync, useSyncStatus } from "@/lib/store/sync";
import { cn } from "@/lib/utils";

type Props = {
  className?: string;
  /** Also says that everything is saved. Without it only what needs attention is shown. */
  always?: boolean;
};

/** Where the data is right now: only in this browser, not saved, or saved. */
export function SyncStatus({ className, always = false }: Props) {
  const t = useTranslations("sync");
  const status = useSyncStatus();
  // Shown right after sign-in, which does not reload the page.
  useEffect(() => void requestSync(), []);

  if (!always && (status === "synced" || status === "syncing")) return null;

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
