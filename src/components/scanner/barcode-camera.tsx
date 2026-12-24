"use client";

import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { Flashlight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { loadBarcodeReader, readProductBarcode } from "@/lib/foods/barcode-reader";

export type CameraError = "insecure" | "denied" | "missing" | "failed";
type Status = "starting" | "scanning" | "reader-failed" | CameraError;

// Pause between frames, so that the phone doesn't heat up.
const FRAME_PAUSE_MS = 80;
const MAX_FRAME_WIDTH = 1280;

export function cameraError(e: unknown): CameraError {
  const name = e instanceof DOMException ? e.name : "";
  if (name === "NotAllowedError" || name === "SecurityError") return "denied";
  if (name === "NotFoundError") return "missing";
  return "failed";
}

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
  const videoRef = useRef<HTMLVideoElement>(null);
  const trackRef = useRef<MediaStreamTrack | null>(null);
  const onDetectedRef = useRef(onDetected);
  const [status, setStatus] = useState<Status>("starting");
  const [attempt, setAttempt] = useState(0);
  const [torch, setTorch] = useState<boolean | null>(null); // null = not supported

  useEffect(() => {
    onDetectedRef.current = onDetected;
  });

  useEffect(() => {
    let stopped = false;
    let stream: MediaStream | null = null;

    async function run() {
      if (!navigator.mediaDevices?.getUserMedia) {
        setStatus("insecure");
        return;
      }
      const reader = loadBarcodeReader();
      reader.catch(() => {}); // reported below, once the camera is on

      const video = videoRef.current;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: { facingMode: { ideal: "environment" }, width: { ideal: 1920 }, height: { ideal: 1080 } },
        });
        if (stopped || !video) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }
        const [track] = stream.getVideoTracks();
        trackRef.current = track;
        track.addEventListener("ended", () => !stopped && setStatus("failed"));
        video.srcObject = stream;
        await video.play();
        // TypeScript's DOM types don't know torch yet.
        const capabilities = track.getCapabilities?.() as { torch?: boolean } | undefined;
        if (!stopped) setTorch(capabilities?.torch ? false : null);
      } catch (e) {
        if (!stopped) setStatus(cameraError(e));
        return;
      }

      try {
        await reader;
        if (stopped) return;
        setStatus("scanning");
        const canvas = document.createElement("canvas");
        let previous: string | null = null;
        while (!stopped) {
          const frame = grabVisibleFrame(video, canvas);
          const code = frame && (await readProductBarcode(frame));
          if (stopped) return;
          // Two reads in a row must agree: a blurry frame can pass the check digit by chance.
          if (code && code === previous) {
            stopped = true;
            navigator.vibrate?.(60);
            onDetectedRef.current(code);
            return;
          }
          if (code) previous = code;
          await new Promise((resolve) => setTimeout(resolve, FRAME_PAUSE_MS));
        }
      } catch {
        if (!stopped) setStatus("reader-failed");
      }
    }

    void run();
    return () => {
      stopped = true;
      trackRef.current = null;
      stream?.getTracks().forEach((track) => track.stop());
    };
  }, [attempt]);

  async function toggleTorch() {
    const next = !torch;
    try {
      await trackRef.current?.applyConstraints({ advanced: [{ torch: next } as MediaTrackConstraintSet] });
      setTorch(next);
    } catch {
      setTorch(null);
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
      {torch !== null && (
        <Button
          type="button"
          variant="secondary"
          size="icon"
          className="absolute right-2 bottom-2"
          aria-label={t("torch")}
          aria-pressed={torch}
          onClick={toggleTorch}
        >
          <Flashlight className={torch ? "fill-current" : undefined} />
        </Button>
      )}
    </div>
  );
}
