"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { ImageUp, ScanText } from "lucide-react";
import { AiLeft, useAiProblem } from "@/components/ai/ai-notice";
import type { CameraError } from "@/components/scanner/barcode-camera";
import { LabelCamera } from "@/components/scanner/label-camera";
import { LabelCrop } from "@/components/scanner/label-crop";
import { Button } from "@/components/ui/button";
import { askAboutLabel, isTired, useAiStatus } from "@/lib/ai/client";
import type { LabelFacts } from "@/lib/ai/types";

type Step =
  | { name: "idle" }
  | { name: "camera" }
  /** No live camera: a photo can still be taken or chosen. */
  | { name: "photo"; reason: CameraError }
  | { name: "crop"; photo: ImageBitmap }
  | { name: "reading" };

const IDLE: Step = { name: "idle" };

/** "Сфоткать этикетку": the AI reads the nutrition table, the user checks the numbers in the form. */
export function LabelReader({ onRead }: { onRead: (facts: LabelFacts) => void }) {
  const t = useTranslations("label");
  const status = useAiStatus();
  const problemText = useAiProblem();
  const [step, setStep] = useState<Step>(IDLE);
  const [error, setError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const request = useRef<AbortController | null>(null);

  useEffect(() => () => request.current?.abort(), []);

  // Without the AI the form is filled in by hand, as before.
  if (!status || status.problem) return null;

  async function read(photo: Blob) {
    const controller = new AbortController();
    request.current = controller;
    setError(null);
    setStep({ name: "reading" });
    const answer = await askAboutLabel<LabelFacts>(photo, controller.signal);
    if (controller.signal.aborted) return;
    setStep(IDLE);
    if ("result" in answer) onRead(answer.result);
    else setError(problemText(answer.error, answer.usage));
  }

  async function open(file: File) {
    setError(null);
    try {
      setStep({ name: "crop", photo: await createImageBitmap(file) });
    } catch {
      setError(t("badPhoto"));
    }
  }

  const photoButton = (
    <Button type="button" variant="outline" className="w-full" onClick={() => fileRef.current?.click()}>
      <ImageUp />
      {t("choosePhoto")}
    </Button>
  );
  const cancel = (
    <Button type="button" variant="ghost" className="w-full" onClick={() => setStep(IDLE)}>
      {t("cancel")}
    </Button>
  );

  return (
    <div className="grid gap-2 rounded-lg border p-3">
      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = ""; // the same photo can be chosen again
          if (file) void open(file);
        }}
      />

      {step.name === "idle" &&
        (isTired(status) ? (
          <p className="text-sm" role="status">
            {problemText("tired", status.usage)}{" "}
            <Link href="/profile#ai" className="text-primary underline underline-offset-4">
              {t("connectOwn")}
            </Link>
          </p>
        ) : (
          <>
            <Button
              type="button"
              variant="secondary"
              onClick={() => {
                setError(null);
                setStep({ name: "camera" });
              }}
            >
              <ScanText />
              {t("open")}
            </Button>
            <p className="text-muted-foreground text-xs">{t("hint")}</p>
            <AiLeft status={status} />
          </>
        ))}

      {step.name === "camera" && (
        <>
          <p className="text-sm">{t("aim")}</p>
          <LabelCamera onPhoto={read} onError={(reason) => setStep({ name: "photo", reason })} />
          {photoButton}
          {cancel}
        </>
      )}

      {step.name === "photo" && (
        <>
          <p className="text-sm">{t(`noCamera.${step.reason}`)}</p>
          {photoButton}
          {cancel}
        </>
      )}

      {step.name === "crop" && <LabelCrop photo={step.photo} onPhoto={read} onCancel={() => setStep(IDLE)} />}

      {step.name === "reading" && (
        <p className="animate-pulse py-2 text-center text-sm" role="status">
          {t("reading")}
        </p>
      )}

      {error && (
        <p className="text-destructive text-sm" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
