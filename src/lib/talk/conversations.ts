"use client";

import { useSyncExternalStore } from "react";
import { createListeners } from "@/lib/browser-store";
import { getData, useAppData } from "@/lib/store/store";
import { loadConversations, type Conversation } from "./remote";

// Who the user can write to, and what is new. Asked for again while the app is on the screen.

const INTERVAL_MS = 60_000;

type Loaded = { ownerId: string; list: Conversation[] };

const NOBODY: Conversation[] = [];
let loaded: Loaded | null = null;
let running: Promise<void> | null = null;
let again = false;
const { notify, subscribe } = createListeners();

async function load(): Promise<void> {
  const { ownerId } = getData();
  if (!ownerId) return;
  try {
    const list = await loadConversations();
    if (getData().ownerId !== ownerId) return; // Signed out in the meantime.
    loaded = { ownerId, list };
    notify();
  } catch {
    // No connection, or the database does not have them yet: what was known stays.
  }
}

export function refreshConversations(): Promise<void> {
  if (running) again = true;
  else {
    running = (async () => {
      do {
        again = false;
        await load();
      } while (again);
    })().finally(() => (running = null));
  }
  return running;
}

/** Keeps the list fresh while the app is open. Returns a function that stops it. */
export function startTalk(): () => void {
  const refresh = () => {
    if (document.visibilityState === "visible") void refreshConversations();
  };
  const timer = setInterval(refresh, INTERVAL_MS);
  window.addEventListener("focus", refresh);
  document.addEventListener("visibilitychange", refresh);
  return () => {
    clearInterval(timer);
    window.removeEventListener("focus", refresh);
    document.removeEventListener("visibilitychange", refresh);
  };
}

/** Empty also while nothing is known: without a connection nobody can be written to. */
export function useConversations(): Conversation[] {
  const ownerId = useAppData()?.ownerId;
  const current = useSyncExternalStore(
    subscribe,
    () => loaded,
    () => null,
  );
  return current && current.ownerId === ownerId ? current.list : NOBODY;
}

export const useUnread = (): number => useConversations().reduce((sum, c) => sum + c.unread, 0);
