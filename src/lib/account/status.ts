"use client";

import { useSyncExternalStore } from "react";
import { reportError } from "@/lib/problems/report";
import { createClient } from "@/lib/supabase/client";
import { PRIVACY_VERSION } from "./privacy";

// What the database says about the account: account_status() in supabase/migrations/20261225190000_registration.sql.
// The last answer is kept in this browser, so that the app opens without internet.

export type AccountStatus = { admin: boolean; setupDone: boolean; privacyVersion: string | null };
type Saved = { userId: string; status: AccountStatus | null };

const STORAGE_KEY = "pomona:account:v1";
let saved: Saved | null | undefined;
/** Asked since the app was opened. */
let askedFor: string | null = null;
const listeners = new Set<() => void>();

function read(): Saved | null {
  if (saved !== undefined) return saved;
  try {
    saved = JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? "null") as Saved | null;
  } catch {
    saved = null;
  }
  return saved;
}

function write(next: Saved) {
  saved = next;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Storage is full or blocked: it is asked again next time.
  }
  listeners.forEach((l) => l());
}

/** undefined = not known yet, null = the database has no registration yet or did not answer. */
export function useAccountStatus(userId: string | null): AccountStatus | null | undefined {
  const current = useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    read,
    () => null,
  );
  return userId && current?.userId === userId ? current.status : undefined;
}

export const isReady = (status: AccountStatus) => status.setupDone && status.privacyVersion === PRIVACY_VERSION;

/** Asks the database once after the app is opened, and again when `again`. */
export async function loadAccountStatus(userId: string, again = false): Promise<void> {
  if (askedFor === userId && !again) return;
  askedFor = userId;
  const { data, error } = await createClient().rpc("account_status");
  if (!error) return write({ userId, status: data as AccountStatus });
  askedFor = null;
  // PGRST202: the migration has not been run. The app works as before.
  if (error.code !== "PGRST202" && navigator.onLine) reportError("sync", error, "account status");
  // Nobody is kept out because of a failure. The next opening asks again.
  if (read()?.userId !== userId) write({ userId, status: null });
}

async function call(name: "accept_privacy" | "finish_setup", args = {}) {
  const { error } = await createClient().rpc(name, args);
  if (error) throw error;
}

export async function acceptPrivacy(userId: string): Promise<void> {
  await call("accept_privacy", { p_version: PRIVACY_VERSION });
  await loadAccountStatus(userId, true);
}

export async function finishSetup(userId: string): Promise<void> {
  await call("finish_setup");
  await loadAccountStatus(userId, true);
}
