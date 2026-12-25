"use client";

import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { Flashlight } from "lucide-react";
import { Button } from "@/components/ui/button";

export type CameraError = "insecure" | "denied" | "missing" | "failed";

function cameraError(e: unknown): CameraError {
  const name = e instanceof DOMException ? e.name : "";
  if (name === "NotAllowedError" || name === "SecurityError") return "denied";
  if (name === "NotFoundError") return "missing";
  return "failed";
}

type Options = {
  width: number;
  height: number;
  onError: (error: CameraError) => void;
  /** The picture is on. */
  onLive: (video: HTMLVideoElement, isStopped: () => boolean) => void;
  /** Another number starts the camera again. */
  attempt?: number;
};

/** The back camera in a <video>. It stops when the component unmounts. */
export function useCamera({ width, height, attempt = 0, ...handlers }: Options) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const trackRef = useRef<MediaStreamTrack | null>(null);
  const handlersRef = useRef(handlers);
  const [torch, setTorch] = useState<boolean | null>(null); // null = not supported

  useEffect(() => {
    handlersRef.current = handlers;
  });

  useEffect(() => {
    let stopped = false;
    let stream: MediaStream | null = null;
    const fail = (error: CameraError) => !stopped && handlersRef.current.onError(error);

    async function run() {
      if (!navigator.mediaDevices?.getUserMedia) return fail("insecure");
      const video = videoRef.current;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: { facingMode: { ideal: "environment" }, width: { ideal: width }, height: { ideal: height } },
        });
        if (stopped || !video) return stream.getTracks().forEach((track) => track.stop());
        const [track] = stream.getVideoTracks();
        trackRef.current = track;
        track.addEventListener("ended", () => fail("failed"));
        video.srcObject = stream;
        await video.play();
        if (stopped) return;
        // TypeScript's DOM types don't know torch yet.
        const capabilities = track.getCapabilities?.() as { torch?: boolean } | undefined;
        setTorch(capabilities?.torch ? false : null);
      } catch (e) {
        return fail(cameraError(e));
      }
      handlersRef.current.onLive(video, () => stopped);
    }

    void run();
    return () => {
      stopped = true;
      trackRef.current = null;
      stream?.getTracks().forEach((track) => track.stop());
    };
  }, [width, height, attempt]);

  async function toggleTorch() {
    const next = !torch;
    try {
      await trackRef.current?.applyConstraints({ advanced: [{ torch: next } as MediaTrackConstraintSet] });
      setTorch(next);
    } catch {
      setTorch(null);
    }
  }

  return { videoRef, torch, toggleTorch };
}

/** Over the corner of the picture, where the phone has a torch. */
export function TorchButton({ torch, onToggle }: { torch: boolean | null; onToggle: () => void }) {
  const t = useTranslations("scanner");
  if (torch === null) return null;
  return (
    <Button
      type="button"
      variant="secondary"
      size="icon"
      className="absolute right-2 bottom-2"
      aria-label={t("torch")}
      aria-pressed={torch}
      onClick={onToggle}
    >
      <Flashlight className={torch ? "fill-current" : undefined} />
    </Button>
  );
}
