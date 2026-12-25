"use client";

import { useState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { DeleteAccountDialog } from "@/components/account/delete-account-dialog";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { exportData } from "@/lib/account/leave";
import { useAccountStatus } from "@/lib/account/status";
import { useAppData } from "@/lib/store/store";

/** The rights of the user: to read the policy, take the data away and delete it. */
export function DataCard() {
  const t = useTranslations("account");
  const ownerId = useAppData()?.ownerId ?? null;
  const account = useAccountStatus(ownerId);
  const [state, setState] = useState<"idle" | "busy" | "failed">("idle");
  const [deleting, setDeleting] = useState(false);

  // Nothing here works before the registration migration.
  if (!ownerId || !account) return null;
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("title")}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3 text-sm">
        <p className="text-muted-foreground">{t("hint")}</p>
        <Button
          variant="outline"
          className="w-full"
          disabled={state === "busy"}
          onClick={async () => {
            setState("busy");
            try {
              await exportData();
              setState("idle");
            } catch (e) {
              console.error("Export failed:", e);
              setState("failed");
            }
          }}
        >
          {state === "busy" ? t("exporting") : t("export")}
        </Button>
        {state === "failed" && (
          <p role="alert" className="text-destructive">
            {t("exportFailed")}
          </p>
        )}
        <Button asChild variant="outline" className="w-full">
          <Link href="/privacy">{t("privacy")}</Link>
        </Button>
        {account.admin ? (
          <p className="text-muted-foreground text-xs">{t("adminStays")}</p>
        ) : (
          <Button variant="ghost" className="text-destructive w-full" onClick={() => setDeleting(true)}>
            {t("delete")}
          </Button>
        )}
      </CardContent>
      <DeleteAccountDialog userId={ownerId} open={deleting} onOpenChange={setDeleting} />
    </Card>
  );
}
