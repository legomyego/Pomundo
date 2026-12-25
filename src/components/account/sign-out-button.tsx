"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { leaveDevice } from "@/lib/account/leave";
import { useAppData } from "@/lib/store/store";

export function SignOutButton() {
  const t = useTranslations("auth");
  const unsaved = (useAppData()?.outbox.length ?? 0) > 0;
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  return (
    <>
      <Button variant="outline" size="sm" disabled={busy} onClick={() => setAsking(true)}>
        {t("signOut")}
      </Button>
      <ConfirmDialog
        open={asking}
        onOpenChange={setAsking}
        title={t("signOutTitle")}
        text={unsaved ? t("signOutUnsaved") : t("signOutText")}
        confirmLabel={t("signOut")}
        onConfirm={() => {
          setBusy(true);
          leaveDevice().catch((e) => {
            console.error("Signing out failed:", e);
            setBusy(false);
          });
        }}
      />
    </>
  );
}
