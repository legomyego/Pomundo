// Pomona: push reminders about shopping. A Supabase Edge Function (Deno), not a part of the Next.js app.
// Turn "Verify JWT" off for it: every action checks the caller itself.
//   setup – makes the keys on the first call and returns the public one
//   test  – sends a notification to the devices of the signed-in caller
//   send  – called every hour by the database, with a secret only the database knows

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
type Subscription = { endpoint: string; p256dh: string; auth: string };

type Texts = { low: string; expiry: string; more: (n: number) => string; list: (n: number) => string; test: string };
const TEXTS: Record<string, Texts> = {
  ru: {
    low: "Заканчивается",
    expiry: "Скоро выйдет срок",
    more: (n) => `и ещё ${n}`,
    list: (n) => `В списке покупок: ${n}`,
    test: "Напоминания работают. Так они и будут выглядеть.",
  },
  lv: {
    low: "Drīz beigsies",
    expiry: "Drīz beigsies derīguma termiņš",
    more: (n) => `un vēl ${n}`,
    list: (n) => `Pirkumu sarakstā: ${n}`,
    test: "Atgādinājumi darbojas. Tā tie izskatīsies.",
  },
  en: {
    low: "Running low",
    expiry: "Best before is near",
    more: (n) => `and ${n} more`,
    list: (n) => `On the shopping list: ${n}`,
    test: "Reminders work. This is what they look like.",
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

/** Returns how many devices got it. */
async function push(config: Config, userId: string, body: string, url = "/shopping"): Promise<number> {
  const { data, error } = await db.from("push_subscriptions").select("endpoint, p256dh, auth").eq("user_id", userId);
  if (error) throw error;
  let sent = 0;
  for (const { endpoint, p256dh, auth } of data as Subscription[]) {
    if (!PUSH_HOSTS.test(new URL(endpoint).hostname)) continue;
    try {
      await webpush.sendNotification(
        { endpoint, keys: { p256dh, auth } },
        JSON.stringify({ title: "Pomona", body, url }),
        {
          vapidDetails: { subject: CONTACT, publicKey: config.publicKey, privateKey: config.privateKey },
          TTL: 6 * 3600,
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

/** Empty until the weight_templates_expiry_plan migration is run. */
async function takeExpiry(): Promise<Expiry[]> {
  const { data, error } = await db.rpc("take_due_expiry");
  if (error?.code === "PGRST202") return [];
  if (error) throw error;
  return data as Expiry[];
}

function reminderText({ locale, low_foods, other_count }: Reminder): string {
  const t = TEXTS[locale] ?? TEXTS.ru;
  return [
    low_foods.length > 0 && `${t.low}: ${names(t, low_foods)}.`,
    other_count > 0 && `${t.list(other_count)}.`,
  ]
    .filter(Boolean)
    .join(" ");
}

const reply = (body: unknown, status = 200) => Response.json(body, { status, headers: CORS });

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") return new Response("ok", { headers: CORS });
  try {
    const { action } = (await request.json().catch(() => ({}))) as { action?: string };
    const config = await loadConfig();

    if (action === "setup") return reply({ publicKey: config.publicKey });

    if (action === "test") {
      const token = request.headers.get("authorization")?.replace(/^Bearer /i, "") ?? "";
      const { data } = await db.auth.getUser(token);
      if (!data.user) return reply({ error: "unauthorized" }, 401);
      const { data: profile } = await db.from("profiles").select("locale").eq("user_id", data.user.id).maybeSingle();
      return reply({ sent: await push(config, data.user.id, (TEXTS[profile?.locale] ?? TEXTS.ru).test) });
    }

    if (action === "send") {
      if (request.headers.get("x-cron-secret") !== config.cronSecret) return reply({ error: "unauthorized" }, 401);
      const { data, error } = await db.rpc("take_due_reminders");
      if (error) throw error;
      // One notification for a person, even when there are both reasons.
      const messages = new Map<string, { text: string; url: string }>();
      for (const r of data as Reminder[]) messages.set(r.user_id, { text: reminderText(r), url: "/shopping" });
      for (const e of await takeExpiry()) {
        const other = messages.get(e.user_id);
        messages.set(e.user_id, { text: [expiryText(e), other?.text].filter(Boolean).join(" "), url: "/pantry" });
      }
      let sent = 0;
      for (const [userId, { text, url }] of messages) sent += await push(config, userId, text, url);
      return reply({ users: messages.size, sent });
    }

    return reply({ error: "unknown action" }, 400);
  } catch (e) {
    console.error(e);
    return reply({ error: "failed" }, 500);
  }
});
