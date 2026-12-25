"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { SignInCard } from "@/components/account/sign-in-card";
import { useAppData } from "@/lib/store/store";
import { startSync, useSyncStatus } from "@/lib/store/sync";

export type SignInProblem = "not_invited" | "failed";

/** The first page of a guest. Whoever is signed in goes on to the diary. */
export function WelcomeView({ problem }: { problem: SignInProblem | null }) {
  const t = useTranslations("welcome");
  const router = useRouter();
  const sync = useSyncStatus();
  const signedIn = useAppData()?.ownerId != null && sync !== "signed_out";
  const [deleted, setDeleted] = useState(false);

  useEffect(() => startSync(), []);
  useEffect(() => {
    const read = () => setDeleted(window.location.hash === "#deleted");
    read(); // Only the browser knows what is after #.
  }, []);
  useEffect(() => {
    if (signedIn) router.replace("/");
  }, [signedIn, router]);

  return (
    <>
      <p className="text-center text-sm">{t("text")}</p>
      {deleted && (
        <p role="status" className="bg-muted rounded-xl px-3 py-2 text-sm">
          {t("deleted")}
        </p>
      )}
      {problem && (
        <p role="alert" className="text-destructive text-sm">
          {t(`problems.${problem}`)}
        </p>
      )}
      <SignInCard />
      <p className="text-muted-foreground text-center text-sm">{t("invited")}</p>
      <p className="text-center text-sm">
        <Link href="/privacy" className="text-primary underline underline-offset-4">
          {t("privacy")}
        </Link>
      </p>
    </>
  );
}
