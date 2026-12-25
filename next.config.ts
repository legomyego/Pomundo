import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";
import { withSerwist } from "@serwist/turbopack";

const withNextIntl = createNextIntlPlugin("./src/i18n/request.ts");

// cacheComponents is off on purpose: the Serwist route handler for Turbopack
// uses route segment config (force-static), which cacheComponents does not allow.
const isDev = process.env.NODE_ENV === "development";
const supabase = process.env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/+$/, "") ?? "";

/**
 * The page may talk only to itself and to Supabase, so even a script that got in could not send the diary anywhere.
 * Inline scripts are allowed, because Next.js needs them on pages that are ready before the request: a nonce would
 * make every page wait for the server, and the copies kept for the work without internet would not open.
 */
const CONTENT_POLICY = Object.entries({
  "default-src": "'self'",
  // The barcode reader is WebAssembly.
  "script-src": `'self' 'unsafe-inline' 'wasm-unsafe-eval'${isDev ? " 'unsafe-eval'" : ""}`,
  "style-src": "'self' 'unsafe-inline'",
  "img-src": "'self' data: blob:",
  "media-src": "'self' blob:",
  "font-src": "'self' data:",
  "connect-src": `'self' ${supabase}${isDev ? " ws:" : ""}`.trim(),
  "worker-src": "'self' blob:",
  "object-src": "'none'",
  "base-uri": "'self'",
  "form-action": "'self'",
  "frame-ancestors": "'none'",
})
  .map(([name, value]) => `${name} ${value}`)
  .join("; ");

const SECURITY_HEADERS = {
  "Content-Security-Policy": CONTENT_POLICY,
  "X-Frame-Options": "DENY",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "Permissions-Policy": "camera=(self), microphone=(), geolocation=(), payment=(), usb=()",
};

const nextConfig: NextConfig = {
  poweredByHeader: false,
  async headers() {
    return [{ source: "/:path*", headers: Object.entries(SECURITY_HEADERS).map(([key, value]) => ({ key, value })) }];
  },
  env: {
    // The commit Vercel builds from: the log of problems says which version had the error.
    NEXT_PUBLIC_APP_VERSION: process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 7) ?? "local",
  },
  experimental: {
    // Pages hold no diary data, only the interface, so a tab loaded once is good until the app is reopened.
    // Signing in or out and changing the language call revalidatePath, which drops these copies.
    staleTimes: { static: 24 * 60 * 60 },
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default withSerwist(withNextIntl(nextConfig));
