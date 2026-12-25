"use client";

import { useEffect, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { SetupView } from "@/components/account/setup-view";
import { BottomNav } from "@/components/layout/bottom-nav";
import { isReady, loadAccountStatus, useAccountStatus } from "@/lib/account/status";
import { useAppData } from "@/lib/store/store";
import { useSyncStatus } from "@/lib/store/sync";

/**
 * Who sees the app: a guest is sent to the start page, a new user goes through the first setup.
 * It is about the screens only, the data is protected by the database. Without internet the app opens as it was.
 */
export function AppGate({ children }: { children: ReactNode }) {
  const t = useTranslations("diary");
  const router = useRouter();
  const data = useAppData();
  const sync = useSyncStatus();
  const ownerId = data?.ownerId ?? null;
  const account = useAccountStatus(ownerId);

  const guest = data !== null && ownerId === null && sync === "signed_out";
  useEffect(() => {
    if (guest) router.replace("/welcome");
  }, [guest, router]);
  useEffect(() => {
    if (ownerId && sync === "synced") void loadAccountStatus(ownerId);
  }, [ownerId, sync]);

  const online = sync === "syncing" || sync === "synced" || sync === "refused";
  /** Not clear yet who it is, or what the database says about them. */
  const waiting = guest || (data !== null && online && (ownerId === null || account === undefined));

  if (ownerId && online && account && !isReady(account)) return <SetupView userId={ownerId} status={account} />;
  return (
    <>
      <main className="mx-auto w-full max-w-md px-4 pt-[max(1rem,env(safe-area-inset-top))] pb-24">
        {waiting ? <p className="text-muted-foreground py-8 text-center text-sm">{t("loading")}</p> : children}
      </main>
      {!waiting && <BottomNav />}
    </>
  );
}
