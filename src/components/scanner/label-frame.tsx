import { LABEL_FRAME } from "@/lib/ai/crop";

const percent = (share: number) => `${share * 100}%`;

/** Where the nutrition table has to be. What is outside is darker and is not sent. */
export function LabelFrame() {
  const { left, top, width, height } = LABEL_FRAME;
  return (
    <div
      className="pointer-events-none absolute rounded-md border-2 border-white/90 shadow-[0_0_0_100vmax_rgb(0_0_0/0.45)]"
      style={{ left: percent(left), top: percent(top), width: percent(width), height: percent(height) }}
    />
  );
}
