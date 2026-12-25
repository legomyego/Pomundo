"use client";

import { useCallback, useEffect, useState } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { SectionHeader } from "@/components/layout/section-header";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { createInvite, deleteInvite, inviteLink, listInvites, type SignupInvite } from "@/lib/account/invites";
import { useAccountStatus } from "@/lib/account/status";
import { useAppData } from "@/lib/store/store";

/** Links to register, made by the administrator. `policyReady` = the policy says who runs the app. */
export function InvitesView({ policyReady }: { policyReady: boolean }) {
  const t = useTranslations("invites");
  const ts = useTranslations("sections");
  const admin = useAccountStatus(useAppData()?.ownerId ?? null)?.admin === true;
  return (
    <section className="space-y-4">
      <SectionHeader title={ts("invites")} />
      {!policyReady && admin && <p className="bg-muted rounded-xl px-3 py-2 text-sm">{t("noPolicy")}</p>}
      {admin ? <Invites /> : <p className="text-muted-foreground text-sm">{t("onlyAdmin")}</p>}
    </section>
  );
}

function Invites() {
  const t = useTranslations("invites");
  const format = useFormatter();
  const [invites, setInvites] = useState<SignupInvite[] | null>(null);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [copied, setCopied] = useState<string | null>(null);

  const run = useCallback(async (action?: () => Promise<unknown>) => {
    setBusy(true);
    try {
      await action?.();
      setInvites(await listInvites());
      setFailed(false);
    } catch (e) {
      console.error("Invitations failed:", e);
      setFailed(true);
    }
    setBusy(false);
  }, []);
  useEffect(() => {
    let open = true;
    listInvites().then(
      (list) => open && setInvites(list),
      () => open && setFailed(true),
    );
    return () => {
      open = false;
    };
  }, []);

  async function send(code: string) {
    const url = inviteLink(code);
    try {
      if (navigator.share && window.matchMedia("(pointer: coarse)").matches) await navigator.share({ url });
      else {
        await navigator.clipboard.writeText(url);
        setCopied(code);
      }
    } catch {
      // Closed without choosing where to send.
    }
  }

  const day = (date: string) => format.dateTime(new Date(date), { day: "numeric", month: "long" });
  function state(i: SignupInvite) {
    if (i.used_at) return t("used", { email: i.email ?? "", date: day(i.used_at) });
    return i.email
      ? t("claimed", { email: i.email, date: day(i.expires_at) })
      : t("waiting", { date: day(i.expires_at) });
  }

  return (
    <>
      <Card>
        <CardContent>
          <form
            className="grid gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (!note.trim()) return;
              void run(() => createInvite(note.trim()));
              setNote("");
            }}
          >
            <Label htmlFor="invite-note">{t("for")}</Label>
            <div className="flex gap-2">
              <Input
                id="invite-note"
                value={note}
                maxLength={60}
                autoComplete="off"
                onChange={(e) => setNote(e.target.value)}
              />
              <Button type="submit" disabled={busy || !note.trim()}>
                {t("create")}
              </Button>
            </div>
            <p className="text-muted-foreground text-xs">{t("hint")}</p>
          </form>
        </CardContent>
      </Card>
      {failed && (
        <p role="alert" className="text-destructive text-sm">
          {t("failed")}
        </p>
      )}
      {invites && invites.length > 0 && (
        <Card className="py-1">
          <ul className="divide-y px-4">
            {invites.map((i) => (
              <li key={i.code} className="space-y-2 py-3">
                <div>
                  <p className="font-medium break-words">{i.note}</p>
                  <p className="text-muted-foreground text-sm break-words">{state(i)}</p>
                </div>
                {!i.used_at && (
                  <div className="flex gap-2">
                    <Button variant="outline" size="sm" onClick={() => send(i.code)}>
                      {copied === i.code ? t("copied") : t("send")}
                    </Button>
                    <Button variant="ghost" size="sm" disabled={busy} onClick={() => run(() => deleteInvite(i.code))}>
                      {t("delete")}
                    </Button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        </Card>
      )}
    </>
  );
}
