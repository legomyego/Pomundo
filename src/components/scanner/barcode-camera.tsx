"use client";

import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { TorchButton, useCamera, type CameraError } from "@/components/scanner/use-camera";
import { Button } from "@/components/ui/button";
import { loadBarcodeReader, readProductBarcode } from "@/lib/foods/barcode-reader";

type Status = "starting" | "scanning" | "reader-failed" | CameraError;

// Pause between frames, so that the phone doesn't heat up.
const FRAME_PAUSE_MS = 80;
const MAX_FRAME_WIDTH = 1280;

/** The part of the frame that is visible on the screen (the video is cropped with object-cover). */
function grabVisibleFrame(video: HTMLVideoElement, canvas: HTMLCanvasElement): ImageData | null {
  const { videoWidth, videoHeight, clientWidth, clientHeight } = video;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!videoWidth || !clientWidth || !clientHeight || !ctx) return null;
  const zoom = Math.max(clientWidth / videoWidth, clientHeight / videoHeight);
  const w = clientWidth / zoom;
  const h = clientHeight / zoom;
  const scale = Math.min(1, MAX_FRAME_WIDTH / w);
  canvas.width = Math.round(w * scale);
  canvas.height = Math.round(h * scale);
  ctx.drawImage(video, (videoWidth - w) / 2, (videoHeight - h) / 2, w, h, 0, 0, canvas.width, canvas.height);
  return ctx.getImageData(0, 0, canvas.width, canvas.height);
}

/** Live camera preview. Calls onDetected once; the camera stops when the component unmounts. */
export function BarcodeCamera({ onDetected }: { onDetected: (code: string) => void }) {
  const t = useTranslations("scanner");
  const onDetectedRef = useRef(onDetected);
  const [status, setStatus] = useState<Status>("starting");
  const [attempt, setAttempt] = useState(0);
  const { videoRef, torch, toggleTorch } = useCamera({
    width: 1920,
    height: 1080,
    attempt,
    onError: setStatus,
    onLive: scan,
  });

  useEffect(() => {
    onDetectedRef.current = onDetected;
  });

  // Together with the camera, not after it.
  useEffect(() => {
    loadBarcodeReader().catch(() => {}); // Reported by scan().
  }, [attempt]);

  async function scan(video: HTMLVideoElement, isStopped: () => boolean) {
    try {
      await loadBarcodeReader();
      if (isStopped()) return;
      setStatus("scanning");
      const canvas = document.createElement("canvas");
      let previous: string | null = null;
      while (!isStopped()) {
        const frame = grabVisibleFrame(video, canvas);
        const code = frame && (await readProductBarcode(frame));
        if (isStopped()) return;
        // Two reads in a row must agree: a blurry frame can pass the check digit by chance.
        if (code && code === previous) {
          navigator.vibrate?.(60);
          onDetectedRef.current(code);
          return;
        }
        if (code) previous = code;
        await new Promise((resolve) => setTimeout(resolve, FRAME_PAUSE_MS));
      }
    } catch {
      if (!isStopped()) setStatus("reader-failed");
    }
  }

  const live = status === "starting" || status === "scanning";

  if (!live) {
    return (
      <div className="bg-muted grid gap-3 rounded-lg p-4 text-sm" role="alert">
        <p>{status === "reader-failed" ? t("readerFailed") : t(`cameraError.${status}`)}</p>
        {status !== "insecure" && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="justify-self-start"
            onClick={() => {
              setStatus("starting");
              setAttempt((n) => n + 1);
            }}
          >
            {t("retry")}
          </Button>
        )}
      </div>
    );
  }

  return (
    <div className="relative aspect-[4/3] overflow-hidden rounded-lg bg-black">
      <video ref={videoRef} playsInline muted className="size-full object-cover" />
      <div className="pointer-events-none absolute inset-x-[10%] inset-y-[24%] rounded-md border-2 border-white/80" />
      {status === "starting" && (
        <p className="absolute inset-0 grid place-items-center text-sm text-white">{t("starting")}</p>
      )}
      <TorchButton torch={torch} onToggle={toggleTorch} />
    </div>
  );
}
