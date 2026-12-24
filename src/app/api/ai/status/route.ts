import { aiJson, aiRoute, readStatus } from "@/lib/ai/server";

/** Whether the AI can be used, how many free requests are left, and which own AI is connected. */
export async function GET() {
  return aiRoute(async () => aiJson(await readStatus()));
}
