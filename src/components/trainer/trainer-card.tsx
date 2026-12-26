"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { CodeForm, InviteButton, Problem, useSharing } from "@/components/household/invite";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { shortName } from "@/lib/household/types";
import { useAppData } from "@/lib/store/store";
import { syncNow, useSyncStatus } from "@/lib/store/sync";
import { refreshConversations } from "@/lib/talk/conversations";
import { acceptTrainer, endAgreement, loadPeople, type TrainerPeople } from "@/lib/trainer/remote";

type Ending = { id: string; name: string | null; role: "client" | "trainer" };

/** Both sides of working with a trainer: the user's trainers and the user's clients. */
export function TrainerCard() {
  const t = useTranslations("trainer");
  const data = useAppData();
  const status = useSyncStatus();
  const [people, setPeople] = useState<TrainerPeople | null>(null);
  const [ending, setEnding] = useState<Ending | null>(null);
  const { busy, problem, run } = useSharing();
  const available = Boolean(data?.people) && status !== "signed_out";

  useEffect(() => {
    if (!available) return;
    let active = true;
    loadPeople().then(
      (next) => active && setPeople(next),
      () => {}, // No connection: the lists stay empty.
    );
    return () => {
      active = false;
    };
  }, [available]);

  if (!available) return null;
  const nameOf = (p: { name: string | null }) => shortName(p.name) ?? t("noName");
  const list = (role: Ending["role"]) =>
    (role === "client" ? people?.clients : people?.trainers)?.map((p) => (
      <li key={p.id} className="flex min-h-10 items-center justify-between gap-2">
        {role === "client" ? (
          <Link href={`/clients?id=${p.id}`} className="text-primary min-w-0 break-words underline underline-offset-4">
            {nameOf(p)}
          </Link>
        ) : (
          <span className="min-w-0 break-words">{nameOf(p)}</span>
        )}
        <Button variant="ghost" size="sm" disabled={busy} onClick={() => setEnding({ ...p, role })}>
          {t("end")}
        </Button>
      </li>
    ));

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("title")}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4 text-sm">
        <section className="space-y-2">
          <h3 className="font-medium">{t("mine")}</h3>
          <ul className="divide-y">{list("trainer")}</ul>
          <CodeForm
            id="trainer-code"
            label={t("code")}
            hint={t("codeHint")}
            submit={t("accept")}
            onCode={async (code) => {
              await acceptTrainer(code);
              setPeople(await loadPeople());
              void syncNow();
              void refreshConversations();
            }}
          />
        </section>
        <section className="space-y-2">
          <h3 className="font-medium">{t("clients")}</h3>
          <ul className="divide-y">{list("client")}</ul>
          <InviteButton kind="trainer" label={t("invite")} />
        </section>
        <Problem problem={problem} />
      </CardContent>
      <ConfirmDialog
        open={ending !== null}
        onOpenChange={(open) => !open && setEnding(null)}
        title={t("endTitle", { name: ending ? nameOf(ending) : "" })}
        text={ending?.role === "client" ? t("endClient") : t("endTrainer")}
        confirmLabel={t("end")}
        onConfirm={() =>
          run(async () => {
            await endAgreement(ending!.id, ending!.role);
            setPeople(await loadPeople());
            void syncNow();
            void refreshConversations();
          })
        }
      />
    </Card>
  );
}
