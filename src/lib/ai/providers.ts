import "server-only";
import type { AiProblem, ChatTurn, OwnProvider } from "./types";

// One request to a language model, whoever runs it. Plain fetch: four small calls don't need four SDKs.

export class AiError extends Error {
  constructor(readonly problem: AiProblem) {
    super(problem);
  }
}

export type Connection =
  | { provider: "cloudflare"; accountId: string; key: string }
  | { [P in OwnProvider]: { provider: P; model: string; key: string } }[OwnProvider];

export type Question = {
  system?: string;
  turns: ChatTurn[];
  /** A JPEG, base64. It goes with the last turn. */
  photo?: string;
  /** Free models only: the others decide themselves. */
  temperature: number;
};

const FREE_MODEL = "@cf/google/gemma-4-26b-a4b-it";
const TIMEOUT_MS = 50_000;

/** Keys of the app itself. null = not set up. */
export function freeConnection(): Connection | null {
  const accountId = process.env.CLOUDFLARE_ACCOUNT_ID;
  const key = process.env.CLOUDFLARE_AI_TOKEN;
  return accountId && key ? { provider: "cloudflare", accountId, key } : null;
}

export async function ask(connection: Connection, question: Question): Promise<string> {
  const text = await (connection.provider === "anthropic"
    ? askAnthropic(connection, question)
    : askOpenAiStyle(connection, question));
  if (!text.trim()) throw new AiError("unavailable");
  return text;
}

/** Cloudflare, OpenRouter and OpenAI take the same request with small differences. */
async function askOpenAiStyle(connection: Exclude<Connection, { provider: "anthropic" }>, question: Question) {
  const { system, turns, photo, temperature } = question;
  const messages = [
    ...(system ? [{ role: "system", content: system }] : []),
    ...turns.map(({ role, content }, i) => ({
      role,
      content:
        photo && i === turns.length - 1
          ? [
              { type: "text", text: content },
              { type: "image_url", image_url: { url: `data:image/jpeg;base64,${photo}` } },
            ]
          : content,
    })),
  ];
  const [url, body] = ((): [string, object] => {
    switch (connection.provider) {
      case "cloudflare":
        return [
          `https://api.cloudflare.com/client/v4/accounts/${connection.accountId}/ai/v1/chat/completions`,
          // Thinking makes this model many times slower and more expensive, and not better at labels.
          { model: FREE_MODEL, max_tokens: 2000, temperature, chat_template_kwargs: { enable_thinking: false } },
        ];
      case "openrouter":
        return ["https://openrouter.ai/api/v1/chat/completions", { model: connection.model, max_tokens: 8000 }];
      case "openai":
        return [
          "https://api.openai.com/v1/chat/completions",
          { model: connection.model, max_completion_tokens: 8000, reasoning_effort: "low" },
        ];
    }
  })();
  const answer = await post<{ choices?: { message?: { content?: string | null; refusal?: string | null } }[] }>(
    connection,
    url,
    { Authorization: `Bearer ${connection.key}` },
    { ...body, messages },
  );
  const message = answer.choices?.[0]?.message;
  if (message?.refusal) throw new AiError("refused");
  return message?.content ?? "";
}

const ANTHROPIC_VERSION = { "anthropic-version": "2026-10-21" };

async function askAnthropic(connection: Connection & { provider: "anthropic" }, question: Question) {
  const { system, turns, photo } = question;
  const answer = await post<{ stop_reason?: string; content?: { type: string; text?: string }[] }>(
    connection,
    "https://api.anthropic.com/v1/messages",
    { "x-api-key": connection.key, ...ANTHROPIC_VERSION },
    {
      model: connection.model,
      max_tokens: 8000,
      output_config: { effort: "low" },
      ...(system && { system }),
      messages: turns.map(({ role, content }, i) => ({
        role,
        content:
          photo && i === turns.length - 1
            ? [
                { type: "image", source: { type: "base64", media_type: "image/jpeg", data: photo } },
                { type: "text", text: content },
              ]
            : content,
      })),
    },
  );
  if (answer.stop_reason === "refusal") throw new AiError("refused");
  return (answer.content ?? []).flatMap((block) => (block.type === "text" ? [block.text ?? ""] : [])).join("");
}

async function post<T>(
  connection: Connection,
  url: string,
  headers: Record<string, string>,
  body: object,
): Promise<T> {
  let response: Response;
  let text: string;
  try {
    response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...headers },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    text = await response.text();
  } catch {
    throw new AiError("unavailable");
  }
  if (!response.ok) {
    // The body explains the error and has no key in it.
    console.error(`AI (${connection.provider}) answered ${response.status}:`, text.slice(0, 500));
    throw new AiError(problemOf(connection, response.status, text));
  }
  try {
    return JSON.parse(text) as T;
  } catch {
    throw new AiError("unavailable");
  }
}

function problemOf({ provider }: Connection, status: number, body: string): AiProblem {
  if (provider === "cloudflare") {
    // 4006 = the free neurons of the day are used up. Other 429s are a short overload.
    return status === 429 && /\b4006\b|daily free allocation/.test(body) ? "everyone_tired" : "unavailable";
  }
  if (status === 401 || status === 403) return "own_key";
  if (status === 402 || status === 429) return "own_quota";
  // Anthropic reports an empty balance as a 400.
  if (status === 400 && /credit balance/i.test(body)) return "own_quota";
  if (status === 400 || status === 404) return "own_model";
  return "unavailable";
}

/** Asks the provider about the model: free of charge, and it fails when the key or the model is wrong. */
export async function checkKey(provider: Exclude<OwnProvider, "openrouter">, model: string, key: string) {
  const [url, headers]: [string, Record<string, string>] =
    provider === "openai"
      ? ["https://api.openai.com/v1/models/", { Authorization: `Bearer ${key}` }]
      : ["https://api.anthropic.com/v1/models/", { "x-api-key": key, ...ANTHROPIC_VERSION }];
  let response: Response;
  try {
    response = await fetch(url + encodeURIComponent(model), { headers, signal: AbortSignal.timeout(15_000) });
  } catch {
    throw new AiError("unavailable");
  }
  if (response.ok) return;
  throw new AiError(problemOf({ provider, model, key }, response.status, await response.text()));
}
