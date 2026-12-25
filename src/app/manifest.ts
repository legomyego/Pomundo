import type { MetadataRoute } from "next";
import { PAGE_COLORS } from "@/lib/theme-script";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Pomundo",
    short_name: "Pomundo",
    description: "Дневник калорий и домашние запасы",
    lang: "ru",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: PAGE_COLORS.light,
    theme_color: PAGE_COLORS.light,
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
