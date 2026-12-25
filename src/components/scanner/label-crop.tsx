"use client";

import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { LabelFrame } from "@/components/scanner/label-frame";
import { Button } from "@/components/ui/button";
import { FormError } from "@/components/ui/form-error";
import { Label } from "@/components/ui/label";
import { cropToFrame, framePlacement, LABEL_FRAME } from "@/lib/ai/crop";

const MAX_ZOOM = 8;

type Props = { photo: ImageBitmap; onPhoto: (photo: Blob) => void; onCancel: () => void };

/** A photo is moved and enlarged until the nutrition table fills the frame. */
export function LabelCrop({ photo, onPhoto, onCancel }: Props) {
  const t = useTranslations("label");
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [zoom, setZoom] = useState(1);
  const [shift, setShift] = useState({ x: 0, y: 0 });
  const [failed, setFailed] = useState(false);
  const dragged = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    const { clientWidth, clientHeight } = canvas;
    const ratio = window.devicePixelRatio || 1;
    canvas.width = clientWidth * ratio;
    canvas.height = clientHeight * ratio;
    const { scale, x, y } = framePlacement(photo, clientWidth, clientHeight, zoom, shift);
    ctx.scale(ratio, ratio);
    ctx.drawImage(photo, x, y, photo.width * scale, photo.height * scale);
  }, [photo, zoom, shift]);

  /** An edge of the photo may not go further in than the frame. */
  function limited(next: { x: number; y: number }, atZoom: number) {
    const { clientWidth, clientHeight } = canvasRef.current!;
    const { scale } = framePlacement(photo, clientWidth, clientHeight, atZoom);
    const clamp = (value: number, size: number, frame: number) => {
      const room = Math.max((size * scale - frame) / 2, 0);
      return Math.min(Math.max(value, -room), room);
    };
    return {
      x: clamp(next.x, photo.width, clientWidth * LABEL_FRAME.width),
      y: clamp(next.y, photo.height, clientHeight * LABEL_FRAME.height),
    };
  }

  function changeZoom(next: number) {
    setZoom(next);
    setShift((s) => limited({ x: (s.x * next) / zoom, y: (s.y * next) / zoom }, next));
  }

  async function send() {
    const { clientWidth, clientHeight } = canvasRef.current!;
    const source = { image: photo, width: photo.width, height: photo.height };
    try {
      onPhoto(await cropToFrame(source, framePlacement(photo, clientWidth, clientHeight, zoom, shift)));
    } catch {
      setFailed(true);
    }
  }

  return (
    <div className="grid gap-3">
      <p className="text-sm">{t("cropHint")}</p>
      <div className="relative aspect-[4/5] max-h-[50dvh] overflow-hidden rounded-lg bg-black">
        <canvas
          ref={canvasRef}
          className="size-full cursor-grab touch-none"
          aria-label={t("cropHint")}
          role="img"
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId);
            dragged.current = { x: e.clientX - shift.x, y: e.clientY - shift.y };
          }}
          onPointerMove={(e) => {
            const start = dragged.current;
            if (start) setShift(limited({ x: e.clientX - start.x, y: e.clientY - start.y }, zoom));
          }}
          onPointerUp={() => (dragged.current = null)}
          onPointerCancel={() => (dragged.current = null)}
        />
        <LabelFrame />
      </div>
      <div className="grid gap-2">
        <Label htmlFor="label-zoom">{t("zoom")}</Label>
        <input
          id="label-zoom"
          type="range"
          className="accent-primary w-full"
          min={1}
          max={MAX_ZOOM}
          step={0.05}
          value={zoom}
          onChange={(e) => changeZoom(Number(e.target.value))}
        />
      </div>
      {failed && <FormError>{t("badPhoto")}</FormError>}
      <div className="flex gap-2">
        <Button type="button" variant="outline" onClick={onCancel}>
          {t("cancel")}
        </Button>
        <Button type="button" className="flex-1" onClick={send}>
          {t("read")}
        </Button>
      </div>
    </div>
  );
}
