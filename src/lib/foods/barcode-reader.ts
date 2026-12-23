import { prepareZXingModule, readBarcodes, type ReaderOptions } from "zxing-wasm/reader";
import { expandUpcE, normalizeBarcode } from "./barcode";

// ZXing compiled to WebAssembly. Browsers have a built-in BarcodeDetector, but iOS Safari doesn't,
// so the same reader is used everywhere. The .wasm file is served by the app, not by a CDN.
const wasmUrl = new URL("zxing-wasm/reader/zxing_reader.wasm", import.meta.url).href;

let ready: Promise<unknown> | null = null;

export function loadBarcodeReader(): Promise<unknown> {
  ready ??= prepareZXingModule({
    overrides: { locateFile: (path: string, prefix: string) => (path.endsWith(".wasm") ? wasmUrl : prefix + path) },
    fireImmediately: true,
  }).catch((e) => {
    ready = null; // allow a retry
    throw e;
  });
  return ready;
}

const OPTIONS: ReaderOptions = {
  formats: ["EAN13", "EAN8", "UPCA", "UPCE"],
  tryHarder: true,
  tryInvert: false,
  maxNumberOfSymbols: 4,
};

/** Returns the first product barcode in the image, normalized. */
export async function readProductBarcode(image: ImageData): Promise<string | null> {
  await loadBarcodeReader();
  for (const result of await readBarcodes(image, OPTIONS)) {
    if (!result.isValid) continue;
    const code = normalizeBarcode(result.format === "UPCE" ? expandUpcE(result.text) : result.text);
    if (code) return code;
  }
  return null;
}
