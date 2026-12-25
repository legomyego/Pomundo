"use client";

import { useSyncExternalStore } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createListeners } from "@/lib/browser-store";
import { refreshCatalog } from "@/lib/foods/catalog";
import { reportError } from "@/lib/problems/report";
import { createClient } from "@/lib/supabase/client";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { afterRefusals, rebase } from "./data";
import { importLocalData } from "./import";
import { RemoteError } from "./database";
import { readSnapshot } from "./read";
import { sendChanges } from "./send";
import { getData, setAliases, setData, setLocalChangeHandler, switchOwner, takeBack } from "./store";

/** not_configured = no Supabase keys, everything stays in this browser. refused = a change was dropped for good. */
export type SyncStatus = "not_configured" | "signed_out" | "syncing" | "synced" | "offline" | "error" | "refused";

const READ_INTERVAL_MS = 15_000;
const RETRY_MS = 30_000;

let status: SyncStatus = isSupabaseConfigured() ? "syncing" : "not_configured";
const { notify, subscribe } = createListeners();

function setStatus(next: SyncStatus) {
  if (next === status) return;
  status = next;
  notify();
}

export function useSyncStatus(): SyncStatus {
  return useSyncExternalStore(
    subscribe,
    () => status,
    () => status,
  );
}

let db: SupabaseClient | null = null;
let lastRead = 0;
/** How many times a fresh copy was asked for, and how many of them have been answered. */
let readsWanted = 0;
let readsDone = 0;
let running: Promise<void> | null = null;
let again = false;
let retryTimer: ReturnType<typeof setTimeout> | undefined;

async function currentUser(db: SupabaseClient): Promise<string | undefined> {
  const { data, error } = await db.auth.getSession();
  if (error) throw error;
  return data.session?.user.id;
}

async function syncOnce(): Promise<SyncStatus> {
  db ??= createClient();
  const userId = await currentUser(db);
  if (!userId) return "signed_out";
  void refreshCatalog(db);

  takeBack(userId);
  const owner = getData().ownerId;
  if (owner && owner !== userId) switchOwner(userId);
  if (owner !== userId) lastRead = 0;

  if (!getData().ownerId) {
    const server = await readSnapshot(db, userId);
    // Signed out in the meantime: the diary must not come back to this device.
    if ((await currentUser(db)) !== userId) return "signed_out";
    // Another tab may have done the import while we were reading.
    if (!getData().ownerId) {
      const imported = importLocalData(getData(), server, userId);
      setAliases(imported.aliases);
      setData(imported.data);
    }
  }

  const { profile, extended, tracked } = getData();
  const { rejected, refusals } = await sendChanges(
    { db, userId, householdId: profile.householdId, extended: extended === true, tracked: tracked === true },
    getData().outbox,
    (saved) => {
      const ids = new Set(saved.map((c) => c.changeId));
      const current = getData();
      setData({ ...current, outbox: current.outbox.filter((c) => !ids.has(c.changeId)) });
    },
  );

  // From here on the owner is checked before every write: signing out empties the copy at any moment.
  if (getData().ownerId !== userId) return "signed_out";
  const { outbox, repaired, dropped } = afterRefusals(getData().outbox, refusals);
  if (refusals.length > 0) setData({ ...getData(), outbox });
  if (repaired) again = true;
  for (const c of dropped) reportError("sync", new Error(`${c.op} ${c.kind} dropped`));

  if (rejected > 0 || readsDone < readsWanted || Date.now() - lastRead > READ_INTERVAL_MS) {
    const answering = readsWanted;
    const server = await readSnapshot(db, userId);
    if (getData().ownerId !== userId) return "signed_out";
    // Changes made while we were reading are still in the outbox.
    setData(rebase(server, userId, getData().outbox));
    lastRead = Date.now();
    readsDone = answering;
    // The new tables have just appeared: send what has been waiting for them.
    const appeared = (server.extended && !extended) || (server.tracked && !tracked);
    if (appeared && getData().outbox.length > 0) again = true;
  }
  if (dropped.length > 0) return "refused";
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
  readsWanted++;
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
