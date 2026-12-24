/** Part of an element, in shares of its size. */
export type Frame = { left: number; top: number; width: number; height: number };

/** The frame on the screen where the nutrition table has to be. */
export const LABEL_FRAME: Frame = { left: 0.06, top: 0.08, width: 0.88, height: 0.84 };

const MAX_SIDE = 1600;
const QUALITY = 0.88;
/** The frame is aimed by eye, so a little around it is taken too. */
const MARGIN = 0.04;

type Source = { image: CanvasImageSource; width: number; height: number };
/** How the source lies in the box: its scale and the position of its left top corner, in box pixels. */
type Placement = { boxWidth: number; boxHeight: number; scale: number; x: number; y: number };

type Size = { width: number; height: number };

/** The source fills the box, as object-fit: cover does it. */
export function coverPlacement(source: Size, boxWidth: number, boxHeight: number): Placement {
  return centered(source, boxWidth, boxHeight, Math.max(boxWidth / source.width, boxHeight / source.height));
}

/** With zoom 1 the whole source is just inside the frame. */
export function framePlacement(
  source: Size,
  boxWidth: number,
  boxHeight: number,
  zoom: number,
  shift = { x: 0, y: 0 },
): Placement {
  const { width, height } = LABEL_FRAME;
  const scale = Math.min((boxWidth * width) / source.width, (boxHeight * height) / source.height) * zoom;
  return centered(source, boxWidth, boxHeight, scale, shift);
}

function centered(source: Size, boxWidth: number, boxHeight: number, scale: number, shift = { x: 0, y: 0 }): Placement {
  return {
    boxWidth,
    boxHeight,
    scale,
    x: (boxWidth - source.width * scale) / 2 + shift.x,
    y: (boxHeight - source.height * scale) / 2 + shift.y,
  };
}

/** Cuts out what is in the frame, as a JPEG small enough to send. */
export async function cropToFrame(source: Source, place: Placement, frame: Frame = LABEL_FRAME): Promise<Blob> {
  const edge = (start: number, size: number, box: number, offset: number, max: number) => {
    const from = ((start - MARGIN) * box - offset) / place.scale;
    const to = ((start + size + MARGIN) * box - offset) / place.scale;
    return [Math.max(from, 0), Math.min(to, max)] as const;
  };
  const [left, right] = edge(frame.left, frame.width, place.boxWidth, place.x, source.width);
  const [top, bottom] = edge(frame.top, frame.height, place.boxHeight, place.y, source.height);
  const width = right - left;
  const height = bottom - top;
  if (!(width > 0) || !(height > 0)) throw new Error("Nothing in the frame");

  const scale = Math.min(1, MAX_SIDE / Math.max(width, height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(width * scale);
  canvas.height = Math.round(height * scale);
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("No 2d context");
  ctx.fillStyle = "white"; // JPEG has no transparency
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(source.image, left, top, width, height, 0, 0, canvas.width, canvas.height);
  return new Promise((resolve, reject) =>
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("No JPEG"))), "image/jpeg", QUALITY),
  );
}
