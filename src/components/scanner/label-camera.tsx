"use client";

import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { Camera, Flashlight } from "lucide-react";
import { cameraError, type CameraError } from "@/components/scanner/barcode-camera";
import { LabelFrame } from "@/components/scanner/label-frame";
import { Button } from "@/components/ui/button";
import { coverPlacement, cropToFrame } from "@/lib/ai/crop";

type Props = {
  onPhoto: (photo: Blob) => void;
  /** There is no live camera here, so a photo has to be chosen. */
  onError: (error: CameraError) => void;
};

/** Live camera with a frame for the nutrition table. Only what is in the frame is sent. */
export function LabelCamera({ onPhoto, onError }: Props) {
  const t = useTranslations("label");
  const ts = useTranslations("scanner");
  const videoRef = useRef<HTMLVideoElement>(null);
  const trackRef = useRef<MediaStreamTrack | null>(null);
  const onErrorRef = useRef(onError);
  const [ready, setReady] = useState(false);
  const [torch, setTorch] = useState<boolean | null>(null); // null = not supported

  useEffect(() => {
    onErrorRef.current = onError;
  });

  useEffect(() => {
    let stopped = false;
    let stream: MediaStream | null = null;

    async function run() {
      if (!navigator.mediaDevices?.getUserMedia) return onErrorRef.current("insecure");
      const video = videoRef.current;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: false,
          // Small print needs more pixels than a barcode.
          video: { facingMode: { ideal: "environment" }, width: { ideal: 2560 }, height: { ideal: 1440 } },
        });
        if (stopped || !video) return stream.getTracks().forEach((track) => track.stop());
        const [track] = stream.getVideoTracks();
        trackRef.current = track;
        track.addEventListener("ended", () => !stopped && onErrorRef.current("failed"));
        video.srcObject = stream;
        await video.play();
        const capabilities = track.getCapabilities?.() as { torch?: boolean } | undefined;
        if (stopped) return;
        setTorch(capabilities?.torch ? false : null);
        setReady(true);
      } catch (e) {
        if (!stopped) onErrorRef.current(cameraError(e));
      }
    }

    void run();
    return () => {
      stopped = true;
      trackRef.current = null;
      stream?.getTracks().forEach((track) => track.stop());
    };
  }, []);

  async function toggleTorch() {
    const next = !torch;
    try {
      await trackRef.current?.applyConstraints({ advanced: [{ torch: next } as MediaTrackConstraintSet] });
      setTorch(next);
    } catch {
      setTorch(null);
    }
  }

  async function shoot() {
    const video = videoRef.current;
    if (!video?.videoWidth) return;
    const source = { image: video, width: video.videoWidth, height: video.videoHeight };
    try {
      onPhoto(await cropToFrame(source, coverPlacement(source, video.clientWidth, video.clientHeight)));
    } catch {
      onErrorRef.current("failed");
    }
  }

  return (
    <div className="grid gap-2">
      <div className="relative aspect-[4/5] max-h-[55dvh] overflow-hidden rounded-lg bg-black">
        <video ref={videoRef} playsInline muted className="size-full object-cover" />
        <LabelFrame />
        {!ready && (
          <p className="absolute inset-0 grid place-items-center text-sm text-white">{ts("starting")}</p>
        )}
        {torch !== null && (
          <Button
            type="button"
            variant="secondary"
            size="icon"
            className="absolute right-2 bottom-2"
            aria-label={ts("torch")}
            aria-pressed={torch}
            onClick={toggleTorch}
          >
            <Flashlight className={torch ? "fill-current" : undefined} />
          </Button>
        )}
      </div>
      <Button type="button" disabled={!ready} onClick={shoot}>
        <Camera />
        {t("shoot")}
      </Button>
    </div>
  );
}
