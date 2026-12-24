"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { createInvite, SharingError, type SharingProblem } from "@/lib/household/actions";

/** Runs something that needs the database and keeps what went wrong. */
export function useSharing() {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<SharingProblem | null>(null);
  async function run(action: () => Promise<void>): Promise<boolean> {
    setBusy(true);
    setProblem(null);
    try {
      await action();
      return true;
    } catch (e) {
      if (!(e instanceof SharingError)) console.error(e);
      setProblem(e instanceof SharingError ? e.reason : "failed");
      return false;
    } finally {
      setBusy(false);
    }
  }
  return { busy, problem, run };
}

export function Problem({ problem }: { problem: SharingProblem | null }) {
  const t = useTranslations("sharing");
  return (
    problem && (
      <p className="text-destructive text-sm" role="alert">
        {t(`problem.${problem}`)}
      </p>
    )
  );
}

/** Makes a code to give to somebody. */
export function InviteButton({ kind, label }: { kind: "household" | "trainer"; label: string }) {
  const t = useTranslations("sharing");
  const { busy, problem, run } = useSharing();
  const [code, setCode] = useState<string | null>(null);
  return (
    <div className="space-y-2">
      <Button
        variant="outline"
        size="sm"
        disabled={busy}
        onClick={() => run(async () => setCode(await createInvite(kind)))}
      >
        {label}
      </Button>
      {code && (
        <p className="text-sm">
          <strong className="font-mono text-lg tracking-wider select-all">{`${code.slice(0, 5)}-${code.slice(5)}`}</strong>
          <span className="text-muted-foreground block text-xs">{t("codeHint")}</span>
        </p>
      )}
      <Problem problem={problem} />
    </div>
  );
}

type CodeFormProps = {
  id: string;
  label: string;
  hint: string;
  submit: string;
  onCode: (code: string) => Promise<void>;
};

/** Takes a code from somebody else. */
export function CodeForm({ id, label, hint, submit, onCode }: CodeFormProps) {
  const { busy, problem, run } = useSharing();
  const [code, setCode] = useState("");
  return (
    <form
      className="grid gap-2"
      onSubmit={async (e) => {
        e.preventDefault();
        if (code.trim() && (await run(() => onCode(code)))) setCode("");
      }}
    >
      <Label htmlFor={id}>{label}</Label>
      <div className="flex gap-2">
        <Input
          id={id}
          value={code}
          onChange={(e) => setCode(e.target.value)}
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
        />
        <Button type="submit" variant="outline" disabled={busy}>
          {submit}
        </Button>
      </div>
      <p className="text-muted-foreground text-xs">{hint}</p>
      <Problem problem={problem} />
    </form>
  );
}
