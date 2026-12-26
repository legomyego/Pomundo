// Pomundo: push reminders about shopping and notifications about messages. A Supabase Edge Function (Deno), not a part of the Next.js app.
// Turn "Verify JWT" off for it: every action checks the caller itself.
//   setup – makes the keys on the first call and returns the public one
//   test  – sends a notification to the devices of the signed-in caller
//   send  – called every hour by the database, with a secret only the database knows
//   photos – called every hour by the database: deletes the photos that are too old or whose message is gone
//   message – called by the database for each new message, with the same secret

import { createClient } from "npm:@supabase/supabase-js@2";
import webpush from "npm:web-push@3.6.7";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
};
/** Push services of the browsers. The address comes from a user, so nothing else is called. */
const PUSH_HOSTS =
  /^(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|[\w.-]+\.push\.apple\.com|[\w.-]+\.notify\.windows\.com)$/;
const CONTACT = "https://github.com"; // The push services want an address of the sender.

type Reminder = { user_id: string; locale: string; low_foods: string[]; other_count: number };
type Expiry = { user_id: string; locale: string; foods: string[] };
type EmptyDiary = { user_id: string; locale: string };
type NewMessage = {
  user_id: string;
  locale: string;
  author: string | null;
  is_offer: boolean;
  is_photo?: boolean;
  conversation: string;
};
type Subscription = { endpoint: string; p256dh: string; auth: string };

type Texts = {
  low: string;
  expiry: string;
  more: (n: number) => string;
  list: (n: number) => string;
  diary: string;
  test: string;
  /** Only who it is from: the screen of a locked phone is seen by everybody. */
  message: string;
  offer: string;
  photo: string;
};
const TEXTS: Record<string, Texts> = {
  ru: {
    low: "Заканчивается",
    expiry: "Скоро выйдет срок",
    more: (n) => `и ещё ${n}`,
    diary: "Сегодня в дневнике пусто. Запишите, что съели, пока помните.",
    list: (n) => `В списке покупок: ${n}`,
    test: "Напоминания работают. Так они и будут выглядеть.",
    message: "Новое сообщение",
    offer: "Новое предложение",
    photo: "Новое фото",
  },
  lv: {
    low: "Drīz beigsies",
    expiry: "Drīz beigsies derīguma termiņš",
    more: (n) => `un vēl ${n}`,
    diary: "Šodien dienasgrāmata ir tukša. Pierakstiet, ko ēdāt, kamēr atceraties.",
    list: (n) => `Pirkumu sarakstā: ${n}`,
    test: "Atgādinājumi darbojas. Tā tie izskatīsies.",
    message: "Jauna ziņa",
    offer: "Jauns piedāvājums",
    photo: "Jauna fotogrāfija",
  },
  en: {
    low: "Running low",
    expiry: "Best before is near",
    more: (n) => `and ${n} more`,
    diary: "The diary is empty today. Write down what you ate while you remember.",
    list: (n) => `On the shopping list: ${n}`,
    test: "Reminders work. This is what they look like.",
    message: "New message",
    offer: "New offer",
    photo: "New photo",
  },
};

function secretKey(): string {
  const keys = Deno.env.get("SUPABASE_SECRET_KEYS");
  const first = keys ? Object.values(JSON.parse(keys) as Record<string, string>)[0] : undefined;
  const key = first ?? Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!key) throw new Error("No secret key in the environment");
  return key;
}

const projectUrl = Deno.env.get("SUPABASE_URL")!;
const db = createClient(projectUrl, secretKey(), { auth: { persistSession: false } });

async function loadConfig() {
  const read = async (args: Record<string, string>) => {
    const { data, error } = await db.rpc("push_config", args).single();
    if (error) throw error;
    return data as { vapid_public: string | null; vapid_private: string | null; cron_secret: string };
  };
  let config = await read({ p_project_url: projectUrl });
  if (!config.vapid_public) {
    const keys = webpush.generateVAPIDKeys();
    // If two calls come at once, both get the pair that was saved first.
    config = await read({ p_vapid_public: keys.publicKey, p_vapid_private: keys.privateKey });
  }
  return { publicKey: config.vapid_public!, privateKey: config.vapid_private!, cronSecret: config.cron_secret };
}
type Config = Awaited<ReturnType<typeof loadConfig>>;

type Message = { body: string; url: string; tag: string; hours: number };

/** The same for one person of many: a failure is written to the log, and the others still get theirs. */
async function pushSafely(...args: Parameters<typeof push>): Promise<number> {
  try {
    return await push(...args);
  } catch (e) {
    console.error("Reminder failed:", e);
    return 0;
  }
}

/** Returns how many devices got it. */
async function push(config: Config, userId: string, message: Message): Promise<number> {
  const { hours, ...content } = message;
  const { data, error } = await db.from("push_subscriptions").select("endpoint, p256dh, auth").eq("user_id", userId);
  if (error) throw error;
  let sent = 0;
  for (const { endpoint, p256dh, auth } of data as Subscription[]) {
    // Inside, so that one bad address does not stop the reminders of everybody else.
    try {
      if (!PUSH_HOSTS.test(new URL(endpoint).hostname)) continue;
      await webpush.sendNotification(
        { endpoint, keys: { p256dh, auth } },
        JSON.stringify({ title: "Pomundo", ...content }),
        {
          vapidDetails: { subject: CONTACT, publicKey: config.publicKey, privateKey: config.privateKey },
          TTL: hours * 3600,
        },
      );
      sent++;
    } catch (e) {
      const status = (e as { statusCode?: number }).statusCode;
      // The browser took the permission back or was removed.
      if (status === 404 || status === 410) await db.from("push_subscriptions").delete().eq("endpoint", endpoint);
      else console.error("Push failed:", status, (e as Error).message);
    }
  }
  return sent;
}

function names(t: Texts, foods: string[]): string {
  const rest = foods.length - 5;
  return `${foods.slice(0, 5).join(", ")}${rest > 0 ? ` ${t.more(rest)}` : ""}`;
}

function expiryText({ locale, foods }: Expiry): string {
  const t = TEXTS[locale] ?? TEXTS.ru;
  return `${t.expiry}: ${names(t, foods)}.`;
}

/** Empty until the migration with this function is run. */
async function take<T>(name: "take_due_expiry" | "take_due_diary"): Promise<T[]> {
  const { data, error } = await db.rpc(name);
  if (error?.code === "PGRST202") return [];
  if (error) throw error;
  return data as T[];
}

function reminderText({ locale, low_foods, other_count }: Reminder): string {
  const t = TEXTS[locale] ?? TEXTS.ru;
  return [low_foods.length > 0 && `${t.low}: ${names(t, low_foods)}.`, other_count > 0 && `${t.list(other_count)}.`]
    .filter(Boolean)
    .join(" ");
}

/** Files can be deleted only through the Storage API. Returns how many there were. */
async function deletePhotos(): Promise<number> {
  let deleted = 0;
  for (let round = 0; round < 20; round++) {
    const { data, error } = await db.rpc("photos_to_delete");
    if (error) throw error;
    const names = (data as { name: string }[]).map((p) => p.name);
    if (names.length === 0) {
      // Without this mark the database stops taking new photos after a day.
      const { error } = await db.rpc("photos_deleted");
      if (error) throw error;
      return deleted;
    }
    const { error: failed } = await db.storage.from("message-photos").remove(names);
    if (failed) throw failed;
    deleted += names.length;
  }
  throw new Error("The photos are still there");
}

const reply = (body: unknown, status = 200) => Response.json(body, { status, headers: CORS });

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") return new Response("ok", { headers: CORS });
  try {
    const { action, id } = (await request.json().catch(() => ({}))) as { action?: string; id?: string };
    const config = await loadConfig();

    if (action === "setup") return reply({ publicKey: config.publicKey });

    if (action === "test") {
      const token = request.headers.get("authorization")?.replace(/^Bearer /i, "") ?? "";
      const { data } = await db.auth.getUser(token);
      if (!data.user) return reply({ error: "unauthorized" }, 401);
      const { data: profile } = await db.from("profiles").select("locale").eq("user_id", data.user.id).maybeSingle();
      const body = (TEXTS[profile?.locale] ?? TEXTS.ru).test;
      return reply({ sent: await push(config, data.user.id, { body, url: "/shopping", tag: "shopping", hours: 6 }) });
    }

    if (action === "send") {
      if (request.headers.get("x-cron-secret") !== config.cronSecret) return reply({ error: "unauthorized" }, 401);
      const { data, error } = await db.rpc("take_due_reminders");
      if (error) throw error;
      // One notification for a person, even when there are both reasons.
      const messages = new Map<string, { text: string; url: string }>();
      for (const r of data as Reminder[]) messages.set(r.user_id, { text: reminderText(r), url: "/shopping" });
      for (const e of await take<Expiry>("take_due_expiry")) {
        const other = messages.get(e.user_id);
        messages.set(e.user_id, { text: [expiryText(e), other?.text].filter(Boolean).join(" "), url: "/pantry" });
      }
      let sent = 0;
      for (const [userId, { text, url }] of messages) {
        sent += await pushSafely(config, userId, { body: text, url, tag: "shopping", hours: 6 });
      }
      // A separate one: it has its own hour and is of no use the next morning.
      const empty = await take<EmptyDiary>("take_due_diary");
      for (const { user_id, locale } of empty) {
        const body = (TEXTS[locale] ?? TEXTS.ru).diary;
        sent += await pushSafely(config, user_id, { body, url: "/", tag: "diary", hours: 3 });
      }
      return reply({ users: messages.size + empty.length, sent });
    }

    if (action === "photos") {
      if (request.headers.get("x-cron-secret") !== config.cronSecret) return reply({ error: "unauthorized" }, 401);
      return reply({ deleted: await deletePhotos() });
    }

    if (action === "message") {
      if (request.headers.get("x-cron-secret") !== config.cronSecret) return reply({ error: "unauthorized" }, 401);
      const { data, error } = await db.rpc("message_push", { p_id: id });
      if (error) throw error;
      let sent = 0;
      for (const { user_id, locale, author, is_offer, is_photo, conversation } of data as NewMessage[]) {
        const t = TEXTS[locale] ?? TEXTS.ru;
        // A new account has the e-mail address for its name, and the whole of it is not needed here.
        const name = author?.replace(/@.*$/, "");
        const body = [is_photo ? t.photo : is_offer ? t.offer : t.message, name].filter(Boolean).join(": ");
        const url = `/family/chat?c=${encodeURIComponent(conversation)}`;
        sent += await pushSafely(config, user_id, { body, url, tag: conversation, hours: 24 });
      }
      return reply({ sent });
    }

    return reply({ error: "unknown action" }, 400);
  } catch (e) {
    console.error(e);
    return reply({ error: "failed" }, 500);
  }
});
