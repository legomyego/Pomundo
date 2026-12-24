import { CHAT_PROMPT } from "@/lib/ai/chat-prompt";
import { ask } from "@/lib/ai/providers";
import { aiProblem, aiRoute, withAi } from "@/lib/ai/server";
import { MAX_CONTEXT_CHARS, MAX_QUESTION_CHARS, MAX_TURNS, type ChatTurn } from "@/lib/ai/types";

export const maxDuration = 60;

const MAX_ANSWER_CHARS = 8_000;

function parseTurns(value: unknown): ChatTurn[] | null {
  if (!Array.isArray(value) || value.length === 0 || value.length > MAX_TURNS) return null;
  const turns = value as Partial<ChatTurn>[];
  const valid = turns.every(
    (turn, i) =>
      // The user speaks first and last, in turns with the AI.
      turn?.role === (i % 2 === 0 ? "user" : "assistant") &&
      typeof turn.content === "string" &&
      turn.content.trim() !== "" &&
      turn.content.length <= (turn.role === "user" ? MAX_QUESTION_CHARS : MAX_ANSWER_CHARS),
  );
  return valid && turns.length % 2 === 1 ? (turns as ChatTurn[]) : null;
}

/** One answer of the chat. It never changes the user's data: it can only propose foods to add. */
export async function POST(request: Request) {
  return aiRoute(async () => {
    const body = (await request.json().catch(() => null)) as { turns?: unknown; context?: unknown } | null;
    const turns = parseTurns(body?.turns);
    const context = body?.context;
    if (!turns || typeof context !== "string" || context.length > MAX_CONTEXT_CHARS) return aiProblem("invalid");
    return withAi((connection) => ask(connection, { system: CHAT_PROMPT + context, turns, temperature: 0.3 }));
  });
}
