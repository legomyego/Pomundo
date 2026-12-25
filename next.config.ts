import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";
import { withSerwist } from "@serwist/turbopack";

const withNextIntl = createNextIntlPlugin("./src/i18n/request.ts");

// cacheComponents is off on purpose: the Serwist route handler for Turbopack
// uses route segment config (force-static), which cacheComponents does not allow.
const nextConfig: NextConfig = {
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
