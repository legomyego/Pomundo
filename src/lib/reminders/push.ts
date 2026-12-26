"use client";

import { reportError } from "@/lib/problems/report";
import { createClient } from "@/lib/supabase/client";
import { isSupabaseConfigured } from "@/lib/supabase/config";

// Push reminders: settings and this browser's subscription. They need a connection, unlike the diary.
// The sender is supabase/functions/reminders.

export type ReminderSettings = {
  enabled: boolean;
  /** 1 = Monday, null = every day. */
  weekday: number | null;
  hour: number;
  /** When to remind that nothing is in the diary today, null = never. Missing = the database cannot do it yet. */
  diaryHour?: number | null;
  /** Tell at once about messages of the family and the trainer. Missing = the database cannot do it yet. */
  messages?: boolean;
};

const DEFAULT_SETTINGS: ReminderSettings = { enabled: false, weekday: null, hour: 10 };

/** The same as in the database. */
const DIARY_HOUR = 20;

export type ReminderState =
  /** needs_install = an iPhone shows notifications only for an app on the Home Screen. */
  | { kind: "unsupported" | "needs_install" | "signed_out" | "not_ready" | "failed" }
  /** subscribed = this very browser gets the notifications. */
  | { kind: "ready"; settings: ReminderSettings; subscribed: boolean };

const TABLE = "reminder_settings";
const FUNCTION = "reminders";

export class RemindersError extends Error {
  constructor(readonly reason: "denied" | "not_deployed" | "failed") {
    super(reason);
  }
}

const isIos = () =>
  /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Mac/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);

function isSupported(): boolean {
  return "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
}

async function currentSubscription(): Promise<PushSubscription | null> {
  const registration = await navigator.serviceWorker.getRegistration();
  return (await registration?.pushManager.getSubscription()) ?? null;
}

export async function loadReminders(): Promise<ReminderState> {
  if (!isSupabaseConfigured()) return { kind: "signed_out" };
  if (!isSupported()) return { kind: isIos() ? "needs_install" : "unsupported" };
  const db = createClient();
  const { data: auth } = await db.auth.getSession();
  if (!auth.session) return { kind: "signed_out" };

  const load = (more: string) => db.from(TABLE).select(`enabled, weekday, hour${more}`).maybeSingle<ReminderSettings>();
  // The columns come with the migrations water_measurements_diary_reminder and messages.
  let added: Partial<ReminderSettings> = { diaryHour: DIARY_HOUR, messages: true };
  let { data, error } = await load(", diaryHour:diary_hour, messages");
  if (error?.code === "42703") {
    added = { diaryHour: DIARY_HOUR };
    ({ data, error } = await load(", diaryHour:diary_hour"));
  }
  if (error?.code === "42703") {
    added = {};
    ({ data, error } = await load(""));
  }
  // The table comes with the reminders migration.
  if (error) return { kind: error.code === "PGRST205" || error.code === "42P01" ? "not_ready" : "failed" };
  const subscribed = Notification.permission === "granted" && (await currentSubscription()) !== null;
  return {
    kind: "ready",
    settings: data ?? { ...DEFAULT_SETTINGS, ...added },
    subscribed,
  };
}

export async function saveSettings({ diaryHour, ...settings }: ReminderSettings): Promise<void> {
  const db = createClient();
  const { data: auth } = await db.auth.getSession();
  if (!auth.session) throw new RemindersError("failed");
  const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const { error } = await db.from(TABLE).upsert({
    user_id: auth.session.user.id,
    ...settings,
    timezone,
    ...(diaryHour !== undefined && { diary_hour: diaryHour }),
  });
  if (error) throw new RemindersError("failed");
}

async function call<T>(action: "setup" | "test"): Promise<T> {
  const { data, error } = await createClient().functions.invoke<T>(FUNCTION, { body: { action } });
  if (error || !data) throw new RemindersError("not_deployed");
  return data;
}

function toBytes(base64url: string): Uint8Array<ArrayBuffer> {
  const text = atob(base64url.replaceAll("-", "+").replaceAll("_", "/"));
  return Uint8Array.from(text, (c) => c.charCodeAt(0));
}

/** Asks for permission and registers this browser. Must be called from a click. */
export async function subscribe(): Promise<void> {
  if ((await Notification.requestPermission()) !== "granted") throw new RemindersError("denied");
  const { publicKey } = await call<{ publicKey: string }>("setup");
  const registration = await navigator.serviceWorker.getRegistration();
  if (!registration) throw new RemindersError("failed"); // `npm run dev` has no service worker.

  const old = await registration.pushManager.getSubscription();
  await old?.unsubscribe(); // It may have been made with another key.
  const subscription = await registration.pushManager
    .subscribe({ userVisibleOnly: true, applicationServerKey: toBytes(publicKey) })
    .catch((e) => {
      console.error("Push subscription failed:", e);
      reportError("push", e);
      throw new RemindersError("failed");
    });
  const { endpoint, keys } = subscription.toJSON();
  const { error } = await createClient().rpc("save_push_subscription", {
    p_endpoint: endpoint,
    p_p256dh: keys?.p256dh,
    p_auth: keys?.auth,
  });
  if (error) throw new RemindersError("failed");
}

/** Stops notifications in this browser only. */
export async function unsubscribe(): Promise<void> {
  if (!isSupported()) return;
  const subscription = await currentSubscription();
  if (!subscription) return;
  await createClient().from("push_subscriptions").delete().eq("endpoint", subscription.endpoint);
  await subscription.unsubscribe();
}

/** Returns how many devices the test notification was sent to. */
export async function sendTest(): Promise<number> {
  return (await call<{ sent: number }>("test")).sent;
}
