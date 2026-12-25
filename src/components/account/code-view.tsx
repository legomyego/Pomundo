"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";

/** Shows the code of a sign-in that was started in another window: see src/lib/account/google.ts. */
export function CodeView() {
  const t = useTranslations("signInCode");
  const [code, setCode] = useState("");
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    const read = () => setCode(window.location.hash.slice(1));
    read(); // Only the browser knows what is after #.
  }, []);

  return (
    <>
      <p className="text-sm">{t("text")}</p>
      <Card>
        <CardContent className="space-y-3">
          <p className="font-mono text-sm break-all select-all">{code}</p>
          <Button
            size="lg"
            className="w-full"
            disabled={!code}
            onClick={async () => {
              await navigator.clipboard.writeText(code).then(
                () => setCopied(true),
                () => {}, // It can still be selected by hand.
              );
            }}
          >
            {copied ? t("copied") : t("copy")}
          </Button>
        </CardContent>
      </Card>
      <p className="text-destructive text-sm">{t("warning")}</p>
      <p className="text-sm">
        <Link href="/welcome" className="text-primary underline underline-offset-4">
          {t("again")}
        </Link>
      </p>
    </>
  );
}
