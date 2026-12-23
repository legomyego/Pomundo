"use client";

import { useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { ImageUp } from "lucide-react";
import { BarcodeCamera } from "@/components/scanner/barcode-camera";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { normalizeBarcode } from "@/lib/foods/barcode";
import { loadBarcodeReader, readProductBarcode } from "@/lib/foods/barcode-reader";

const MAX_PHOTO_SIDE = 2000;

async function photoToImageData(file: File): Promise<ImageData> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, MAX_PHOTO_SIDE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("No 2d context");
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return ctx.getImageData(0, 0, canvas.width, canvas.height);
}

/** Three ways to get a barcode: live camera, a photo (works without https), digits by hand. */
export function ScanStep({ onCode }: { onCode: (code: string) => void }) {
  const t = useTranslations("scanner");
  const fileRef = useRef<HTMLInputElement>(null);
  const [digits, setDigits] = useState("");
  const [readingPhoto, setReadingPhoto] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handlePhoto(file: File) {
    setError(null);
    setReadingPhoto(true);
    try {
      await loadBarcodeReader();
    } catch {
      setError(t("readerFailed"));
      setReadingPhoto(false);
      return;
    }
    const code = await photoToImageData(file)
      .then(readProductBarcode)
      .catch(() => null);
    setReadingPhoto(false);
    if (code) onCode(code);
    else setError(t("photoNotFound"));
  }

  function handleDigits(e: React.FormEvent) {
    e.preventDefault();
    const code = normalizeBarcode(digits);
    if (code) onCode(code);
    else setError(t("invalidCode"));
  }

  return (
    <div className="grid min-w-0 gap-4">
      <BarcodeCamera onDetected={onCode} />

      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = ""; // the same photo can be chosen again
          if (file) void handlePhoto(file);
        }}
      />
      <Button type="button" variant="outline" disabled={readingPhoto} onClick={() => fileRef.current?.click()}>
        <ImageUp />
        {readingPhoto ? t("readingPhoto") : t("fromPhoto")}
      </Button>

      <form onSubmit={handleDigits} className="grid gap-2">
        <Label htmlFor="barcode-digits">{t("manualLabel")}</Label>
        <div className="flex gap-2">
          <Input
            id="barcode-digits"
            inputMode="numeric"
            autoComplete="off"
            value={digits}
            onChange={(e) => setDigits(e.target.value)}
          />
          <Button type="submit" variant="secondary">
            {t("find")}
          </Button>
        </div>
      </form>

      {error && (
        <p className="text-destructive text-sm" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
