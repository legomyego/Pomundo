export type Jpeg = { blob: Blob; width: number; height: number };
type Part = { left: number; top: number; width: number; height: number };

/** Draws a part of the image anew, so nothing else that was in the file (place, date, camera) is in the result. */
export async function makeJpeg(image: CanvasImageSource, part: Part, maxSide: number, quality: number): Promise<Jpeg> {
  const scale = Math.min(1, maxSide / Math.max(part.width, part.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(part.width * scale));
  canvas.height = Math.max(1, Math.round(part.height * scale));
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("No 2d context");
  ctx.fillStyle = "white"; // JPEG has no transparency
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(image, part.left, part.top, part.width, part.height, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("No JPEG"))), "image/jpeg", quality),
  );
  return { blob, width: canvas.width, height: canvas.height };
}
