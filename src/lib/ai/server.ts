import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { createClient } from "@/lib/supabase/server";
import { AiError, freeConnection, type Connection } from "./providers";
import { decryptKey, encryptKey } from "./secret";
import type { AiAnswer, AiProblem, AiStatus, AiUsage, OwnAi, OwnProvider } from "./types";

type Session = { db: SupabaseClient; userId: string };
type Counter = { ok?: boolean; left: number; limit: number };

const HTTP_STATUS: Partial<Record<AiProblem, number>> = {
  signed_out: 401,
  invalid: 400,
  too_large: 413,
  unreadable: 422,
  tired: 429,
  everyone_tired: 429,
  own_quota: 429,
  not_configured: 503,
  needs_database: 503,
};

/** Answers are about one person and one moment, so nobody may keep them. */
export const aiJson = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

export const aiProblem = (error: AiProblem, usage: AiUsage | null = null) =>
  aiJson({ error, usage }, HTTP_STATUS[error] ?? 502);

/** Runs a route. Anything thrown becomes an answer the app understands. */
export async function aiRoute(run: () => Promise<Response>): Promise<Response> {
  try {
    return await run();
  } catch (e) {
    if (e instanceof AiError) return aiProblem(e.problem);
    console.error("AI request failed:", e);
    return aiProblem("unavailable");
  }
}

export async function requireUser(): Promise<Session> {
  if (!isSupabaseConfigured()) throw new AiError("not_configured");
  const db = await createClient();
  const { data } = await db.auth.getClaims();
  if (!data) throw new AiError("signed_out");
  return { db, userId: data.claims.sub };
}

/** A table or a function the database does not have yet. */
const MISSING = new Set(["PGRST202", "PGRST205", "42P01", "42883"]);

function check(error: { code: string; message: string } | null) {
  if (!error) return;
  if (MISSING.has(error.code)) throw new AiError("needs_database");
  throw new Error(`${error.code} ${error.message}`);
}

/** The day of the counter is in UTC, like that of Cloudflare. */
function nextReset(): string {
  const now = new Date();
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1)).toISOString();
}

async function counter(db: SupabaseClient, name: "ai_status" | "ai_take" | "ai_give_back") {
  const { data, error } = await db.rpc(name);
  check(error);
  const { ok = true, left, limit } = data as Counter;
  return { ok, usage: { left, limit, resetsAt: nextReset() } satisfies AiUsage };
}

type ConnectionRow = { provider: OwnProvider; model: string; encrypted_key: string; key_hint: string };

async function readOwn({ db, userId }: Session): Promise<ConnectionRow | null> {
  const { data, error } = await db
    .from("ai_connections")
    .select("provider, model, encrypted_key, key_hint")
    .eq("user_id", userId)
    .maybeSingle<ConnectionRow>();
  check(error);
  return data;
}

export async function readStatus(): Promise<AiStatus> {
  try {
    const session = await requireUser();
    const [own, { usage }] = await Promise.all([readOwn(session), counter(session.db, "ai_status")]);
    return {
      problem: !own && !freeConnection() ? "not_configured" : null,
      usage,
      own: own && { provider: own.provider, model: own.model, keyHint: own.key_hint },
    };
  } catch (e) {
    if (e instanceof AiError) return { problem: e.problem, usage: null, own: null };
    throw e;
  }
}

/**
 * Asks the user's own AI if there is one, otherwise the free one, which counts requests.
 * A free request that failed is given back, unless `run` itself could not use the answer.
 */
export async function withAi<T>(run: (connection: Connection) => Promise<T>): Promise<Response> {
  const session = await requireUser();
  const own = await readOwn(session);
  if (own) {
    const key = decryptKey(own.encrypted_key, session.userId);
    if (!key) throw new AiError("own_key");
    const result = await run({ provider: own.provider, model: own.model, key });
    return aiJson({ result, usage: null } satisfies AiAnswer<T>);
  }

  const free = freeConnection();
  if (!free) throw new AiError("not_configured");
  const { ok, usage } = await counter(session.db, "ai_take");
  if (!ok) return aiProblem("tired", usage);
  try {
    return aiJson({ result: await run(free), usage } satisfies AiAnswer<T>);
  } catch (e) {
    const problem = e instanceof AiError ? e.problem : "unavailable";
    if (!(e instanceof AiError)) console.error("AI request failed:", e);
    if (problem === "unreadable" || problem === "refused") return aiProblem(problem, usage);
    const returned = await counter(session.db, "ai_give_back").catch(() => null);
    return aiProblem(problem, returned?.usage ?? usage);
  }
}

export async function saveOwn({ db, userId }: Session, provider: OwnProvider, model: string, key: string): Promise<OwnAi> {
  const keyHint = key.slice(-4);
  const { error } = await db.from("ai_connections").upsert({
    user_id: userId,
    provider,
    model,
    encrypted_key: encryptKey(key, userId),
    key_hint: keyHint,
    updated_at: new Date().toISOString(),
  });
  check(error);
  return { provider, model, keyHint };
}

export async function changeModel({ db, userId }: Session, model: string): Promise<void> {
  const { error } = await db.from("ai_connections").update({ model }).eq("user_id", userId);
  check(error);
}

export async function removeOwn({ db, userId }: Session): Promise<void> {
  const { error } = await db.from("ai_connections").delete().eq("user_id", userId);
  check(error);
}
