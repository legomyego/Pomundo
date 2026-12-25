"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Camera } from "lucide-react";
import { LabelFrame } from "@/components/scanner/label-frame";
import { TorchButton, useCamera, type CameraError } from "@/components/scanner/use-camera";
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
  const [ready, setReady] = useState(false);
  // Small print needs more pixels than a barcode.
  const { videoRef, torch, toggleTorch } = useCamera({
    width: 2560,
    height: 1440,
    onError,
    onLive: () => setReady(true),
  });

  async function shoot() {
    const video = videoRef.current;
    if (!video?.videoWidth) return;
    const source = { image: video, width: video.videoWidth, height: video.videoHeight };
    try {
      onPhoto(await cropToFrame(source, coverPlacement(source, video.clientWidth, video.clientHeight)));
    } catch {
      onError("failed");
    }
  }

  return (
    <div className="grid gap-2">
      <div className="relative aspect-[4/5] max-h-[55dvh] overflow-hidden rounded-lg bg-black">
        <video ref={videoRef} playsInline muted className="size-full object-cover" />
        <LabelFrame />
        {!ready && <p className="absolute inset-0 grid place-items-center text-sm text-white">{ts("starting")}</p>}
        <TorchButton torch={torch} onToggle={toggleTorch} />
      </div>
      <Button type="button" disabled={!ready} onClick={shoot}>
        <Camera />
        {t("shoot")}
      </Button>
    </div>
  );
}
