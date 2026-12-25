"use client";

import { useCallback, useEffect, useState } from "react";
import { reportError } from "@/lib/problems/report";
import { getData } from "@/lib/store/store";

// What was typed into a form and not saved yet. Changing the tab removes the screen with everything in it,
// and a phone may close the app in the background, so the text waits here, in this browser only.

const PREFIX = "pomona:draft:v1:";
const LOCAL = "local"; // Typed before the first sign-in.
const MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;
/** Drafts that are shown in a list and wait until the user removes them. */
export const RECIPE_DRAFT = "recipe/";

type Saved = { at: string; value: unknown };

/** Storage full or blocked: the drafts last until the page is closed. null = removed. */
const inMemory = new Map<string, string | null>();

function read(name: string): Saved | null {
  try {
    const raw = inMemory.has(name) ? inMemory.get(name) : window.localStorage.getItem(name);
    return raw ? (JSON.parse(raw) as Saved) : null;
  } catch {
    return null;
  }
}

function write(name: string, raw: string | null) {
  try {
    if (raw === null) window.localStorage.removeItem(name);
    else window.localStorage.setItem(name, raw);
    inMemory.delete(name);
  } catch (e) {
    if (!inMemory.has(name)) reportError("storage", e);
    inMemory.set(name, raw);
  }
}

function names(prefix: string): string[] {
  let stored: string[] = [];
  try {
    stored = Object.keys(window.localStorage);
  } catch {
    // Blocked: only what is in memory.
  }
  return [...new Set([...stored, ...inMemory.keys()])].filter((n) => n.startsWith(prefix) && read(n) !== null);
}

/** Every account has its own drafts. The first one to sign in takes those typed before, as it does with the diary. */
function ownPrefix(): string {
  const { ownerId } = getData();
  const own = `${PREFIX}${ownerId ?? LOCAL}:`;
  if (ownerId) {
    const local = `${PREFIX}${LOCAL}:`;
    for (const name of names(local)) {
      const target = own + name.slice(local.length);
      if (!read(target)) write(target, JSON.stringify(read(name)));
      write(name, null);
    }
  }
  return own;
}

export function loadDraft<T>(key: string): T | null {
  return (read(ownPrefix() + key)?.value as T | undefined) ?? null;
}

export function saveDraft(key: string, value: unknown) {
  write(ownPrefix() + key, JSON.stringify({ at: new Date().toISOString(), value } satisfies Saved));
}

export function removeDraft(key: string) {
  write(ownPrefix() + key, null);
}

/** Drafts whose key starts with `start`, the latest first. */
export function listDrafts<T>(start: string): { key: string; value: T }[] {
  const own = ownPrefix();
  return names(own + start)
    .map((name) => ({ key: name.slice(own.length), ...read(name)! }))
    .sort((a, b) => b.at.localeCompare(a.at))
    .map(({ key, value }) => ({ key, value: value as T }));
}

/** Forgotten half-filled forms, not recipes. */
export function removeOldDrafts() {
  const own = ownPrefix();
  for (const name of names(own)) {
    const old = Date.now() - Date.parse(read(name)!.at) > MAX_AGE_MS;
    if (old && !name.startsWith(own + RECIPE_DRAFT)) write(name, null);
  }
}

/** A draft of an earlier version of the app may lack what was added to the form later. */
function complete<T>(saved: T, start: T): T {
  const isRecord = (v: unknown) => typeof v === "object" && v !== null && !Array.isArray(v);
  return isRecord(saved) && isRecord(start) ? { ...start, ...saved } : saved;
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/**
 * useState whose value outlives the screen, until clear() or reset(). Only for what is drawn in the browser
 * after the data has loaded: there is no storage on the server.
 * `start` is a value that is not saved yet either, such as a recipe read from a page.
 */
export function useDraft<T>(key: string, initial: T, start: T = initial) {
  const [first] = useState(initial);
  const [{ value, restored }, setState] = useState(() => {
    const saved = loadDraft<T>(key);
    return { value: saved === null ? start : complete(saved, start), restored: saved !== null };
  });
  const changed = !same(value, first);

  useEffect(() => {
    if (changed) saveDraft(key, value);
    else removeDraft(key);
  }, [key, value, changed]);

  const set = useCallback(
    (next: T | ((value: T) => T)) =>
      setState((s) => ({ ...s, value: next instanceof Function ? next(s.value) : next })),
    [],
  );
  /** Saved for good: the draft is not needed. The form keeps what it shows. */
  const clear = useCallback(() => removeDraft(key), [key]);
  /** Back to how the form was before typing. */
  const reset = useCallback(() => setState({ value: first, restored: false }), [first]);

  return { value, set, changed, restored: restored && changed, clear, reset };
}
