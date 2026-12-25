"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { startGoogle } from "@/lib/account/google";
import { claimInvite } from "@/lib/account/invites";

/** The page of an invitation link. The address typed here is the only one that can register with it. */
export function JoinView() {
  const t = useTranslations("join");
  const [code, setCode] = useState("");
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<"no_code" | "bad_email" | "failed" | null>(null);

  useEffect(() => {
    const read = () => setCode(window.location.hash.slice(1));
    read(); // Only the browser knows what is after #.
    window.addEventListener("hashchange", read);
    return () => window.removeEventListener("hashchange", read);
  }, []);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setProblem(null);
    const result = await claimInvite(code, email);
    if (result === "ok" && (await startGoogle(email.trim()))) return;
    setBusy(false);
    setProblem(result === "ok" ? "failed" : result);
  }

  return (
    <>
      <p className="text-center text-sm">{t("text")}</p>
      <Card>
        <CardContent>
          <form className="space-y-4" onSubmit={submit}>
            <div className="grid gap-2">
              <Label htmlFor="join-code">{t("code")}</Label>
              <Input
                id="join-code"
                value={code}
                required
                autoComplete="off"
                autoCapitalize="characters"
                spellCheck={false}
                onChange={(e) => setCode(e.target.value)}
              />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="join-email">{t("email")}</Label>
              <Input
                id="join-email"
                type="email"
                value={email}
                required
                autoComplete="email"
                onChange={(e) => setEmail(e.target.value)}
              />
              <p className="text-muted-foreground text-xs">{t("emailHint")}</p>
            </div>
            {problem && (
              <p role="alert" className="text-destructive text-sm">
                {t(`problems.${problem}`)}
              </p>
            )}
            <Button type="submit" size="lg" className="w-full" disabled={busy}>
              {t("next")}
            </Button>
          </form>
        </CardContent>
      </Card>
      <p className="text-center text-sm">
        <Link href="/privacy" className="text-primary underline underline-offset-4">
          {t("privacy")}
        </Link>
      </p>
    </>
  );
}
