"use client";

import { useSyncExternalStore } from "react";

// What is kept in localStorage of this browser and read by several components.

/** null = nothing saved, or the storage is corrupt or blocked. */
export function readJson<T>(key: string): T | null {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

/** Storage full or blocked (private mode): the value lasts in memory until the page is closed. */
export function writeJson(key: string, value: unknown, onError?: (e: unknown) => void): boolean {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch (e) {
    onError?.(e);
    return false;
  }
}

/** Who has to be told about a change. */
export function createListeners() {
  const listeners = new Set<() => void>();
  return {
    notify: () => listeners.forEach((l) => l()),
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
  };
}

/** `parse` checks what was saved. `server` is for the server render and the first one in the browser. */
export function createStore<T>(key: string, parse: (saved: unknown) => T, server: T) {
  const { notify, subscribe } = createListeners();
  let current: { value: T } | null = null;
  const get = (): T => (current ??= { value: parse(readJson(key)) }).value;
  return {
    get,
    set(value: T, onError?: (e: unknown) => void) {
      current = { value };
      notify();
      writeJson(key, value, onError);
    },
    use: (): T => useSyncExternalStore(subscribe, get, () => server),
  };
}
