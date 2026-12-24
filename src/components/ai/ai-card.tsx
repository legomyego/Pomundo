"use client";

import { useState } from "react";
import { useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { AiLeft, useAiProblem } from "@/components/ai/ai-notice";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/select";
import { changeOwnAi, useAiStatus } from "@/lib/ai/client";
import { isModelId, MODELS, type OwnAi, type OwnProvider } from "@/lib/ai/types";

const KEY_PAGES = {
  openai: "https://platform.openai.com/api-keys",
  anthropic: "https://platform.claude.com/settings/keys",
} as const;
type KeyProvider = keyof typeof KEY_PAGES;

/** How many free requests are left, and the way to use one's own AI instead. */
export function AiCard() {
  const t = useTranslations("ai");
  const status = useAiStatus();
  const problemText = useAiProblem();
  const failed = useSearchParams().get("ai") === "failed";
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Without an account or the table there is nothing to connect to.
  if (!status || status.problem === "signed_out") return null;
  const unusable = status.problem !== null;

  async function run(...change: Parameters<typeof changeOwnAi>): Promise<boolean> {
    setBusy(true);
    setError(null);
    const problem = await changeOwnAi(...change);
    setBusy(false);
    if (problem) setError(problemText(problem, null));
    return problem === null;
  }

  return (
    <Card id="ai" className="scroll-mt-4">
      <CardHeader>
        <CardTitle>{t("cardTitle")}</CardTitle>
      </CardHeader>
      <CardContent className="grid gap-4 text-sm">
        {unusable ? (
          <p className="text-muted-foreground break-words">{problemText(status.problem!, null)}</p>
        ) : status.own ? (
          <Connected key={status.own.model} own={status.own} busy={busy} run={run} />
        ) : (
          <>
            <div className="grid gap-1">
              <p>{t("freeHint")}</p>
              <AiLeft status={status} />
            </div>
            <details open={failed || undefined}>
              <summary className="cursor-pointer font-medium">{t("connectOwn")}</summary>
              <div className="mt-3 grid gap-5">
                <p className="text-muted-foreground">{t("ownHint")}</p>
                <div className="grid gap-2">
                  <Button asChild variant="outline">
                    {/* Not a page of the app, so no Link: it would be loaded in advance. */}
                    <a href="/api/ai/openrouter">{t("openrouter")}</a>
                  </Button>
                  <p className="text-muted-foreground text-xs">{t("openrouterHint")}</p>
                  {failed && !error && (
                    <p className="text-destructive" role="alert">
                      {t("openrouterFailed")}
                    </p>
                  )}
                </div>
                <KeyForm busy={busy} run={run} />
              </div>
            </details>
          </>
        )}
        {error && (
          <p className="text-destructive" role="alert">
            {error}
          </p>
        )}
      </CardContent>
    </Card>
  );
}

type Run = (...change: Parameters<typeof changeOwnAi>) => Promise<boolean>;

function KeyForm({ busy, run }: { busy: boolean; run: Run }) {
  const t = useTranslations("ai");
  const [provider, setProvider] = useState<KeyProvider>("openai");
  const [model, setModel] = useState(MODELS.openai[0]);
  const [key, setKey] = useState("");

  return (
    <form
      className="grid gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        void run("POST", { provider, model, key: key.trim() });
      }}
    >
      <p>{t("keyHint")}</p>
      <div className="grid gap-2">
        <Label htmlFor="ai-provider">{t("provider")}</Label>
        <NativeSelect
          id="ai-provider"
          value={provider}
          onChange={(e) => {
            const next = e.target.value as KeyProvider;
            setProvider(next);
            setModel(MODELS[next][0]);
          }}
        >
          {(Object.keys(KEY_PAGES) as KeyProvider[]).map((p) => (
            <option key={p} value={p}>
              {t(`providers.${p}`)}
            </option>
          ))}
        </NativeSelect>
      </div>
      <ModelSelect provider={provider} value={model} onChange={setModel} />
      <div className="grid gap-2">
        <Label htmlFor="ai-key">{t("key")}</Label>
        <Input
          id="ai-key"
          type="password"
          autoComplete="off"
          spellCheck={false}
          value={key}
          onChange={(e) => setKey(e.target.value)}
        />
        <a
          href={KEY_PAGES[provider]}
          target="_blank"
          rel="noreferrer"
          className="text-primary text-xs underline underline-offset-4"
        >
          {t("getKey")}
        </a>
      </div>
      <Button type="submit" disabled={busy || !key.trim()}>
        {busy ? t("connecting") : t("connect")}
      </Button>
    </form>
  );
}

function Connected({ own, busy, run }: { own: OwnAi; busy: boolean; run: Run }) {
  const t = useTranslations("ai");
  const known = MODELS[own.provider].includes(own.model);
  const [other, setOther] = useState(known ? "" : own.model);
  return (
    <>
      <p>{t("connected", { provider: t(`providers.${own.provider}`), hint: own.keyHint })}</p>
      <ModelSelect
        provider={own.provider}
        value={known ? own.model : ""}
        disabled={busy}
        onChange={(model) => model && run("PATCH", { model })}
      />
      {own.provider === "openrouter" && (
        <form
          className="grid gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            void run("PATCH", { model: other.trim() });
          }}
        >
          <Label htmlFor="ai-other-model">{t("otherModel")}</Label>
          <div className="flex gap-2">
            <Input
              id="ai-other-model"
              autoComplete="off"
              spellCheck={false}
              value={other}
              onChange={(e) => setOther(e.target.value)}
            />
            <Button
              type="submit"
              variant="outline"
              disabled={busy || !isModelId(other.trim()) || other.trim() === own.model}
            >
              {t("choose")}
            </Button>
          </div>
        </form>
      )}
      <Button variant="outline" disabled={busy} onClick={() => run("DELETE")}>
        {t("disconnect")}
      </Button>
      <p className="text-muted-foreground text-xs">{t("disconnectHint")}</p>
    </>
  );
}

type ModelSelectProps = {
  provider: OwnProvider;
  /** Empty = another one, not from the list. */
  value: string;
  disabled?: boolean;
  onChange: (model: string) => void;
};

function ModelSelect({ provider, value, disabled, onChange }: ModelSelectProps) {
  const t = useTranslations("ai");
  return (
    <div className="grid gap-2">
      <Label htmlFor="ai-model">{t("model")}</Label>
      <NativeSelect id="ai-model" value={value} disabled={disabled} onChange={(e) => onChange(e.target.value)}>
        {value === "" && <option value="">{t("otherModel")}</option>}
        {MODELS[provider].map((model, i) => (
          <option key={model} value={model}>
            {/* The cheapest one goes first in every list. */}
            {i === 0 ? t("cheapest", { model }) : model}
          </option>
        ))}
      </NativeSelect>
    </div>
  );
}
