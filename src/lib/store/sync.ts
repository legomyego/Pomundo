"use client";

import { useSyncExternalStore } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { refreshCatalog } from "@/lib/foods/catalog";
import { reportError } from "@/lib/problems/report";
import { createClient } from "@/lib/supabase/client";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { rebase } from "./data";
import { importLocalData } from "./import";
import { readSnapshot, RemoteError, sendChanges } from "./remote";
import { getData, setAliases, setData, setLocalChangeHandler, switchOwner, takeBack } from "./store";

/** not_configured = no Supabase keys, everything stays in this browser. */
export type SyncStatus = "not_configured" | "signed_out" | "syncing" | "synced" | "offline" | "error";

const READ_INTERVAL_MS = 15_000;
const RETRY_MS = 30_000;

let status: SyncStatus = isSupabaseConfigured() ? "syncing" : "not_configured";
const listeners = new Set<() => void>();

function setStatus(next: SyncStatus) {
  if (next === status) return;
  status = next;
  listeners.forEach((l) => l());
}

export function useSyncStatus(): SyncStatus {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => status,
    () => status,
  );
}

let db: SupabaseClient | null = null;
let lastRead = 0;
let running: Promise<void> | null = null;
let again = false;
let retryTimer: ReturnType<typeof setTimeout> | undefined;

async function syncOnce(): Promise<SyncStatus> {
  db ??= createClient();
  const { data: auth, error } = await db.auth.getSession();
  if (error) throw error;
  const userId = auth.session?.user.id;
  if (!userId) return "signed_out";
  void refreshCatalog(db);

  takeBack(userId);
  const owner = getData().ownerId;
  if (owner && owner !== userId) switchOwner(userId);
  if (owner !== userId) lastRead = 0;

  if (!getData().ownerId) {
    const server = await readSnapshot(db, userId);
    // Another tab may have done the import while we were reading.
    if (!getData().ownerId) {
      const imported = importLocalData(getData(), server, userId);
      setAliases(imported.aliases);
      setData(imported.data);
    }
  }

  const { profile, extended, tracked } = getData();
  const rejected = await sendChanges(
    { db, userId, householdId: profile.householdId, extended: extended === true, tracked: tracked === true },
    getData().outbox,
    (saved) => {
      const ids = new Set(saved.map((c) => c.changeId));
      const current = getData();
      setData({ ...current, outbox: current.outbox.filter((c) => !ids.has(c.changeId)) });
    },
  );

  if (rejected > 0 || Date.now() - lastRead > READ_INTERVAL_MS) {
    const server = await readSnapshot(db, userId);
    // Changes made while we were reading are still in the outbox.
    setData(rebase(server, userId, getData().outbox));
    lastRead = Date.now();
    // The new tables have just appeared: send what has been waiting for them.
    const appeared = (server.extended && !extended) || (server.tracked && !tracked);
    if (appeared && getData().outbox.length > 0) again = true;
  }
  return rejected > 0 && getData().outbox.length > 0 ? "error" : "synced";
}

/** One tab at a time, where the browser supports locks (https and localhost). */
async function exclusively(run: () => Promise<SyncStatus>): Promise<SyncStatus> {
  return navigator.locks ? await navigator.locks.request("pomona-sync", run) : run();
}

/** Sends local changes and, at most every 15 seconds, reads what other devices saved. */
export function requestSync(): Promise<void> {
  if (!isSupabaseConfigured()) return Promise.resolve();
  if (running) again = true;
  else running = run().finally(() => (running = null));
  return running;
}

/** Saves everything and reads the database again, for changes that are made in the database itself. */
export async function syncNow(): Promise<void> {
  lastRead = 0;
  await requestSync();
}

async function run(): Promise<void> {
  clearTimeout(retryTimer);
  try {
    do {
      again = false;
      if (getData().outbox.length > 0 || !getData().ownerId) setStatus("syncing");
      setStatus(await exclusively(syncOnce));
    } while (again);
  } catch (e) {
    const offline = !navigator.onLine || (e instanceof RemoteError && e.isOffline);
    if (!offline) {
      console.error("Sync failed:", e);
      reportError("sync", e);
    }
    setStatus(offline ? "offline" : "error");
    retryTimer = setTimeout(requestSync, RETRY_MS);
  }
}

/** Keeps syncing while the app is open. Returns a function that stops it. */
export function startSync(): () => void {
  const sync = () => void requestSync();
  const onVisible = () => {
    if (document.visibilityState === "visible") sync();
  };
  setLocalChangeHandler(sync);
  window.addEventListener("online", sync);
  window.addEventListener("focus", sync);
  document.addEventListener("visibilitychange", onVisible);
  sync();
  return () => {
    setLocalChangeHandler(() => {});
    window.removeEventListener("online", sync);
    window.removeEventListener("focus", sync);
    document.removeEventListener("visibilitychange", onVisible);
    clearTimeout(retryTimer);
  };
}
