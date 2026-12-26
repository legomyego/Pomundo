/// <reference lib="webworker" />
import { defaultCache } from "@serwist/turbopack/worker";
import type { PrecacheEntry, SerwistGlobalConfig } from "serwist";
import { NetworkOnly, Serwist } from "serwist";

declare global {
  interface WorkerGlobalScope extends SerwistGlobalConfig {
    __SW_MANIFEST: (PrecacheEntry | string)[] | undefined;
  }
}

declare const self: ServiceWorkerGlobalScope;

const serwist = new Serwist({
  precacheEntries: self.__SW_MANIFEST,
  skipWaiting: true,
  clientsClaim: true,
  navigationPreload: true,
  runtimeCaching: [
    {
      // Supabase answers must never come from the cache: sync would take old data for new,
      // and a photo of a conversation must not stay on the device.
      matcher: ({ url, sameOrigin }) => !sameOrigin && /^\/(rest|auth|storage)\/v1\//.test(url.pathname),
      handler: new NetworkOnly(),
    },
    {
      // How many requests are left, and the way to OpenRouter and back.
      matcher: ({ url, sameOrigin }) => sameOrigin && url.pathname.startsWith("/api/ai/"),
      handler: new NetworkOnly(),
    },
    {
      // The way back from Google, once for each sign-in.
      matcher: ({ url, sameOrigin }) => sameOrigin && url.pathname.startsWith("/auth/"),
      handler: new NetworkOnly(),
    },
    ...defaultCache,
  ],
});

type PushMessage = { title: string; body: string; url: string; tag?: string };

// Sent by supabase/functions/reminders.
self.addEventListener("push", (event) => {
  const { title, body, url, tag = "shopping" } = event.data?.json() as PushMessage;
  // A new reminder or message replaces the old one of the same kind, but not silently.
  const options: NotificationOptions & { renotify: boolean } = {
    body,
    icon: "/icons/icon-192.png",
    tag,
    renotify: true,
    data: { url },
  };
  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = new URL((event.notification.data as { url: string }).url, self.location.origin).href;
  event.waitUntil(
    (async () => {
      const [open] = await self.clients.matchAll({ type: "window" });
      if (!open) return void (await self.clients.openWindow(url));
      await open.focus();
      await open.navigate(url);
    })(),
  );
});

serwist.addEventListeners();
