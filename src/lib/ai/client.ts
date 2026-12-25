"use client";

import { useEffect, useSyncExternalStore } from "react";
import { reportError } from "@/lib/problems/report";
import type { FoundFoods } from "@/lib/foods/found";
import type { AiAnswer, AiProblem, AiStatus, AiUsage } from "./types";

// What the browser knows about the AI: whether it can be used and how many free requests are left.

let status: AiStatus | null = null;
let readAt = 0;
let reading: Promise<void> | null = null;
const listeners = new Set<() => void>();
const FRESH_MS = 60_000;

export function setAiStatus(next: AiStatus) {
  status = next;
  readAt = Date.now();
  listeners.forEach((l) => l());
}

async function readStatus() {
  try {
    const res = await fetch("/api/ai/status");
    if (res.ok) setAiStatus((await res.json()) as AiStatus);
  } catch {
    // Offline: the app works as usual, only without the AI.
  }
}

export function refreshAiStatus(): Promise<void> {
  reading ??= readStatus().finally(() => (reading = null));
  return reading;
}

/** null = not known yet, or there is no internet. */
export function useAiStatus(): AiStatus | null {
  useEffect(() => {
    if (Date.now() - readAt > FRESH_MS) void refreshAiStatus();
  }, []);
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => status,
    () => null,
  );
}

/** Free requests are over for today. */
export const isTired = ({ own, usage }: AiStatus) => !own && usage?.left === 0;

type Asked<T> = { result: T } | { error: AiProblem | "offline"; usage: AiUsage | null };

async function ask<T>(url: string, init: RequestInit): Promise<Asked<T>> {
  let answer: AiAnswer<T>;
  try {
    const res = await fetch(url, { method: "POST", ...init });
    answer = (await res.json()) as AiAnswer<T>;
  } catch (e) {
    reportError("ai", e, url);
    return { error: navigator.onLine ? "unavailable" : "offline", usage: null };
  }
  if (answer.usage && status) setAiStatus({ ...status, usage: answer.usage });
  if ("error" in answer && answer.error === "unavailable") reportError("ai", new Error("unavailable"), url);
  return "result" in answer ? answer : { error: answer.error, usage: answer.usage };
}

export const askAboutLabel = <T>(photo: Blob, signal: AbortSignal) =>
  ask<T>("/api/ai/label", { body: photo, headers: { "Content-Type": "image/jpeg" }, signal });

export const askFoodByName = (name: string, locale: string, signal: AbortSignal) =>
  ask<FoundFoods>("/api/foods/by-name", {
    body: JSON.stringify({ name, locale }),
    headers: { "Content-Type": "application/json" },
    signal,
  });

export const askChat = (body: { turns: unknown; context: string }) =>
  ask<string>("/api/ai/chat", { body: JSON.stringify(body), headers: { "Content-Type": "application/json" } });

/** Connects, changes or disconnects the user's own AI. Returns what went wrong. */
export async function changeOwnAi(
  method: "POST" | "PATCH" | "DELETE",
  body?: object,
): Promise<AiProblem | "offline" | null> {
  try {
    const res = await fetch("/api/ai/connection", {
      method,
      ...(body && { body: JSON.stringify(body), headers: { "Content-Type": "application/json" } }),
    });
    const answer = (await res.json()) as AiStatus | { error: AiProblem };
    if ("error" in answer) return answer.error;
    setAiStatus(answer);
    return null;
  } catch {
    return navigator.onLine ? "unavailable" : "offline";
  }
}
