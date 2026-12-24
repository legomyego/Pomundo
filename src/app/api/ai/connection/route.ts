import { checkKey } from "@/lib/ai/providers";
import { canKeepKeys } from "@/lib/ai/secret";
import { aiJson, aiProblem, aiRoute, changeModel, readStatus, removeOwn, requireUser, saveOwn } from "@/lib/ai/server";
import { isModelId } from "@/lib/ai/types";

type Body = { provider?: unknown; model?: unknown; key?: unknown } | null;

/** Connects the user's own OpenAI or Claude key. OpenRouter has its own way in, see ../openrouter. */
export async function POST(request: Request) {
  return aiRoute(async () => {
    const session = await requireUser();
    if (!canKeepKeys()) return aiProblem("not_configured");
    const { provider, model, key } = ((await request.json().catch(() => null)) as Body) ?? {};
    if ((provider !== "openai" && provider !== "anthropic") || !isModelId(model)) return aiProblem("invalid");
    // Only what can stand in a header.
    if (typeof key !== "string" || !/^[\x21-\x7e]{20,500}$/.test(key)) return aiProblem("own_key");
    await checkKey(provider, model, key);
    await saveOwn(session, provider, model, key);
    return aiJson(await readStatus());
  });
}

export async function PATCH(request: Request) {
  return aiRoute(async () => {
    const session = await requireUser();
    const { model } = ((await request.json().catch(() => null)) as Body) ?? {};
    if (!isModelId(model)) return aiProblem("invalid");
    await changeModel(session, model);
    return aiJson(await readStatus());
  });
}

export async function DELETE() {
  return aiRoute(async () => {
    await removeOwn(await requireUser());
    return aiJson(await readStatus());
  });
}
