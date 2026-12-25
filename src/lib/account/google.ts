"use client";

import { createClient } from "@/lib/supabase/client";

// Sign-in with Google (OAuth with PKCE). The browser that starts it keeps a secret in a cookie, and only with this
// secret can the code that comes back be used. An iPhone opens Google on top of an app from the Home Screen, in a
// window that may have other cookies. Then src/app/auth/callback shows the code, to be pasted into the app.

export async function startGoogle(email?: string): Promise<boolean> {
  const { error } = await createClient().auth.signInWithOAuth({
    provider: "google",
    options: {
      redirectTo: `${window.location.origin}/auth/callback`,
      // The right account is offered first; without an address Google lets the person choose.
      queryParams: email ? { login_hint: email } : { prompt: "select_account" },
    },
  });
  if (error) console.error("Google sign-in failed:", error.message);
  return !error;
}

/** Uses the code shown by the other window. */
export async function finishGoogle(code: string): Promise<boolean> {
  const { error } = await createClient().auth.exchangeCodeForSession(code.trim());
  if (error) console.error("Google sign-in failed:", error.message);
  return !error;
}

/** An app opened from the Home Screen of an iPhone or iPad. */
export const isIosApp = () => (navigator as Navigator & { standalone?: boolean }).standalone === true;
