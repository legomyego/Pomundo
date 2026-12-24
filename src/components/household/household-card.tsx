"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Check } from "lucide-react";
import { CodeForm, InviteButton, Problem, useSharing } from "@/components/household/invite";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { joinHousehold, leaveHousehold } from "@/lib/household/actions";
import { shortName, type Person } from "@/lib/household/types";
import { updateProfile } from "@/lib/profile/actions";
import { useAppData } from "@/lib/store/store";
import { useSyncStatus } from "@/lib/store/sync";

/** Who shares the stock and the shopping list. */
export function HouseholdCard() {
  const t = useTranslations("household");
  const data = useAppData();
  const status = useSyncStatus();
  const { busy, problem, run } = useSharing();
  /** The person to take out; the user = leaving. */
  const [leaving, setLeaving] = useState<Person | null>(null);

  // null also means that the database has no families yet.
  if (!data?.people || status === "signed_out") return null;
  const { people, ownerId } = data;
  const me = people.find((p) => p.id === ownerId);
  const nameOf = (p: Person) => shortName(p.name) ?? t("noName");

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("title")}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4 text-sm">
        <p className="text-muted-foreground">{t("hint")}</p>
        <NameForm key={data.profile.displayName} initial={shortName(data.profile.displayName) ?? ""} />

        {people.length > 1 && (
          <ul className="divide-y" aria-label={t("title")}>
            {people.map((p) => (
              <li key={p.id} className="flex min-h-10 items-center justify-between gap-2">
                <span className="min-w-0 break-words">
                  {nameOf(p)}
                  {p.id === ownerId && <span className="text-muted-foreground"> · {t("you")}</span>}
                </span>
                {(p.id === ownerId || me?.role === "owner") && (
                  <Button variant="ghost" size="sm" disabled={busy} onClick={() => setLeaving(p)}>
                    {p.id === ownerId ? t("leave") : t("remove")}
                  </Button>
                )}
              </li>
            ))}
          </ul>
        )}
        <Problem problem={problem} />

        <InviteButton kind="household" label={t("invite")} />
        <CodeForm
          id="household-code"
          label={t("code")}
          hint={people.length > 1 ? t("joinOther") : t("joinHint")}
          submit={t("join")}
          onCode={joinHousehold}
        />
      </CardContent>

      <ConfirmDialog
        open={leaving !== null}
        onOpenChange={(open) => !open && setLeaving(null)}
        title={leaving?.id === ownerId ? t("leaveTitle") : t("removeTitle", { name: leaving ? nameOf(leaving) : "" })}
        text={leaving?.id === ownerId ? t("leaveText") : t("removeText")}
        confirmLabel={leaving?.id === ownerId ? t("leave") : t("remove")}
        onConfirm={() => run(() => leaveHousehold(leaving!.id === ownerId ? undefined : leaving!.id))}
      />
    </Card>
  );
}

function NameForm({ initial }: { initial: string }) {
  const t = useTranslations("household");
  const [name, setName] = useState(initial);
  return (
    <form
      className="grid gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        if (name.trim()) updateProfile({ displayName: name.trim() });
      }}
    >
      <Label htmlFor="display-name">{t("yourName")}</Label>
      <div className="flex gap-2">
        <Input
          id="display-name"
          value={name}
          maxLength={60}
          onChange={(e) => setName(e.target.value)}
          autoComplete="nickname"
        />
        <Button
          type="submit"
          variant="outline"
          size="icon"
          aria-label={t("saveName")}
          disabled={!name.trim() || name.trim() === initial}
        >
          <Check />
        </Button>
      </div>
    </form>
  );
}
