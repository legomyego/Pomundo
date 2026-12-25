"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { SignInForm } from "@/components/profile/sign-in-form";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { finishGoogle, isIosApp, startGoogle } from "@/lib/account/google";
import { requestSync, useSyncStatus } from "@/lib/store/sync";

/** Google first; the password is for accounts made in the dashboard. */
export function SignInCard() {
  const t = useTranslations("auth");
  const router = useRouter();
  const sync = useSyncStatus();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [iosApp, setIosApp] = useState(false);

  useEffect(() => {
    // Known only in the browser. The window of Google may also have signed this app in, so look when it closes.
    const look = () => {
      setIosApp(isIosApp());
      setBusy(false);
      void requestSync();
    };
    look();
    window.addEventListener("focus", look);
    window.addEventListener("pageshow", look);
    return () => {
      window.removeEventListener("focus", look);
      window.removeEventListener("pageshow", look);
    };
  }, []);
  useEffect(() => {
    if (sync === "synced") router.refresh();
  }, [sync, router]);

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("signInTitle")}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <Button
          className="w-full"
          size="lg"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            setFailed(false);
            if (await startGoogle()) return;
            setBusy(false);
            setFailed(true);
          }}
        >
          {t("google")}
        </Button>
        {failed && (
          <p role="alert" className="text-destructive text-sm">
            {t("failed")}
          </p>
        )}
        {iosApp && <CodeForm />}
        <details>
          <summary className="text-primary cursor-pointer text-sm">{t("byPassword")}</summary>
          <div className="pt-4">
            <SignInForm />
          </div>
        </details>
      </CardContent>
    </Card>
  );
}

/** Only in an app on the Home Screen of an iPhone: see src/lib/account/google.ts. */
function CodeForm() {
  const t = useTranslations("auth");
  const [code, setCode] = useState("");
  const [state, setState] = useState<"idle" | "busy" | "failed">("idle");
  return (
    <form
      className="grid gap-2"
      onSubmit={async (e) => {
        e.preventDefault();
        if (!code.trim()) return;
        setState("busy");
        if (await finishGoogle(code)) window.location.replace("/");
        else setState("failed");
      }}
    >
      <Label htmlFor="google-code">{t("code")}</Label>
      <div className="flex gap-2">
        <Input
          id="google-code"
          value={code}
          onChange={(e) => setCode(e.target.value)}
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
        />
        <Button type="submit" variant="outline" disabled={state === "busy"}>
          {t("useCode")}
        </Button>
      </div>
      <p className="text-muted-foreground text-xs">{t("codeHint")}</p>
      {state === "failed" && (
        <p role="alert" className="text-destructive text-sm">
          {t("codeFailed")}
        </p>
      )}
    </form>
  );
}
