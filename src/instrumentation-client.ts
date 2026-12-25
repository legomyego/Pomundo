import { reportError, sendSoon, visitScreen } from "@/lib/problems/report";

// Runs before the app itself, so it also sees the errors of its start.

visitScreen(window.location.pathname);

window.addEventListener("error", ({ error, message, filename }) => {
  // Browser extensions run on the same page.
  if (filename && !filename.startsWith(window.location.origin)) return;
  reportError("window", error ?? message);
});
window.addEventListener("unhandledrejection", ({ reason }) => reportError("promise", reason));

// What has been waiting since the last time.
window.addEventListener("online", sendSoon);
sendSoon();

export function onRouterTransitionStart(url: string) {
  visitScreen(new URL(url, window.location.href).pathname);
}
