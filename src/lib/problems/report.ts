import { toDateKey } from "@/lib/dates";
import { newId, stableId } from "@/lib/ids";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { codePlaces, describeError, isNoise } from "./describe";

// The log of problems. Reports wait in the browser and go to the table problem_reports
// (supabase/migrations/20261225130000_problem_reports.sql) when there is internet and somebody is signed in.
// Nothing here throws: a broken log must not break the app.

/** Where an error was caught. */
export type ProblemSource = "window" | "promise" | "screen" | "sync" | "storage" | "catalog" | "push" | "ai";

type Problem = {
  id: string;
  source: ProblemSource | "message";
  message: string;
  screen: string;
  details: string;
  version: string;
  device: string;
  times: number;
  at: string;
};

const STORAGE_KEY = "pomona:problems:v1";
const MAX_WAITING = 50;
const MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;
const BATCH = 20; // as in report_problems()
const SEND_INTERVAL_MS = 60_000;
export const MAX_MESSAGE_CHARS = 2000;

// ---------------------------------------------------------------------------
// The queue. It lives in localStorage; in memory when that is full or blocked.
// ---------------------------------------------------------------------------
let inMemory: Problem[] | null = null;

function readQueue(): Problem[] {
  if (inMemory) return inMemory;
  try {
    const saved = JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? "[]") as Problem[];
    return Array.isArray(saved) ? saved.filter((p) => Date.now() - Date.parse(p.at) < MAX_AGE_MS) : [];
  } catch {
    return [];
  }
}

function writeQueue(queue: Problem[]) {
  try {
    if (queue.length > 0) window.localStorage.setItem(STORAGE_KEY, JSON.stringify(queue));
    else window.localStorage.removeItem(STORAGE_KEY);
    inMemory = null;
  } catch {
    inMemory = queue;
  }
}

function add(problem: Problem) {
  const queue = readQueue();
  const same = queue.find((p) => p.id === problem.id);
  if (same) {
    writeQueue(queue.map((p) => (p === same ? { ...p, times: p.times + 1, at: problem.at } : p)));
    return;
  }
  // When there is no room, the oldest error goes; what a person wrote stays as long as possible.
  if (queue.length >= MAX_WAITING) {
    const oldest = queue.findIndex((p) => p.source !== "message");
    queue.splice(Math.max(oldest, 0), 1);
  }
  writeQueue([...queue, problem]);
}

// ---------------------------------------------------------------------------
// Sending
// ---------------------------------------------------------------------------
let sending: Promise<void> | null = null;
let timer: ReturnType<typeof setTimeout> | undefined;
let lastSent = 0;

async function send(): Promise<void> {
  const batch = readQueue().slice(0, BATCH);
  if (batch.length === 0 || !isSupabaseConfigured() || !navigator.onLine) return;
  lastSent = Date.now();
  try {
    // Loaded only when needed: this file is a part of the very first script of the page.
    const { createClient } = await import("@/lib/supabase/client");
    const db = createClient();
    const { data } = await db.auth.getSession();
    if (!data.session) return;
    const { error } = await db.rpc("report_problems", { p_problems: batch });
    // Class 22 and 23: the database will never take these. Anything else, such as a missing function, can be fixed.
    if (error && !/^2[23]/.test(error.code)) return;
  } catch {
    return;
  }
  const sent = new Map(batch.map((p) => [p.id, p.times]));
  writeQueue(
    readQueue()
      .map((p) => ({ ...p, times: p.times - (sent.get(p.id) ?? 0) })) // it may have happened again meanwhile
      .filter((p) => p.times > 0),
  );
  if (readQueue().length > 0) sendSoon();
}

function sendNow(): Promise<void> {
  sending ??= send().finally(() => (sending = null));
  return sending;
}

/** At most once a minute, so that an error in a loop does not flood the database. */
export function sendSoon() {
  if (timer) return;
  timer = setTimeout(
    () => {
      timer = undefined;
      void sendNow();
    },
    Math.max(2_000, lastSent + SEND_INTERVAL_MS - Date.now()),
  );
}

// ---------------------------------------------------------------------------
// What the app calls
// ---------------------------------------------------------------------------
const MAX_SCREENS = 5;
let screens: string[] = [];

/** Remembers the way to the current screen. Only the path: a query can hold codes and names. */
export function visitScreen(path: string) {
  if (screens.at(-1) !== path) screens = [...screens, path].slice(-MAX_SCREENS);
}

function circumstances() {
  const installed = window.matchMedia("(display-mode: standalone)").matches;
  return {
    version: process.env.NEXT_PUBLIC_APP_VERSION ?? "",
    device: [
      navigator.userAgent.slice(0, 300),
      installed ? "installed" : "browser tab",
      `${window.innerWidth}x${window.innerHeight}`,
      document.documentElement.lang,
    ].join(" | "),
    times: 1,
    at: new Date().toISOString(),
  };
}

/** Writes an error to the log. `context` must be words from the code, never what a person typed. */
export function reportError(source: ProblemSource, error: unknown, context?: string) {
  if (typeof window === "undefined" || !isSupabaseConfigured()) return;
  try {
    if (isNoise(error)) return;
    const message = [context, describeError(error)].filter(Boolean).join(": ");
    const screen = window.location.pathname;
    const { version, device, ...rest } = circumstances();
    add({
      // One row a day for the same error, however often it happens.
      id: stableId([toDateKey(new Date()), source, message, screen, version, navigator.userAgent].join("|")),
      source,
      message,
      screen,
      details: codePlaces(error),
      version,
      device,
      ...rest,
    });
    sendSoon();
  } catch {
    // Nothing more can be done.
  }
}

/** Sends what a person wrote. "waiting" = it stays in this browser until it can be sent. */
export async function reportMessage(text: string): Promise<"sent" | "waiting"> {
  const id = newId();
  add({
    id,
    source: "message",
    message: text.trim().slice(0, MAX_MESSAGE_CHARS),
    screen: screens.join(" > "),
    details: "",
    ...circumstances(),
  });
  const isWaiting = () => readQueue().some((p) => p.id === id);
  await sending; // This one may have started without the new message.
  // Errors that came earlier go in the same order, so the message may be in the last of a few batches.
  for (let i = 0; i < Math.ceil(MAX_WAITING / BATCH) && isWaiting(); i++) await sendNow();
  return isWaiting() ? "waiting" : "sent";
}
