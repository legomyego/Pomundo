import { choosePrompt, isLocale, parseChoice, parseEnglish, toEnglishPrompt } from "@/lib/ai/food-name";
import { AiError, ask, type Connection } from "@/lib/ai/providers";
import { aiJson, aiProblem, aiRoute, withAi } from "@/lib/ai/server";
import type { AiAnswer } from "@/lib/ai/types";
import { MAX_FOOD_NAME_CHARS, MAX_FOUND, type FoundFoods } from "@/lib/foods/found";
import { searchUsda } from "@/lib/foods/usda";
import { takeRequest } from "@/lib/limits";

export const maxDuration = 60;

const answer = (result: FoundFoods) => aiJson({ result, usage: null } satisfies AiAnswer<FoundFoods>);

/**
 * КБЖУ of a food without a label, by its name. The database knows English only, so the AI translates the name
 * and picks the fitting rows. Without the AI the name is searched as it is.
 */
export async function POST(request: Request) {
  return aiRoute(async () => {
    const body = (await request.json().catch(() => null)) as { name?: unknown; locale?: unknown } | null;
    const name = typeof body?.name === "string" ? body.name.trim() : "";
    const locale = body?.locale;
    if (!name || name.length > MAX_FOOD_NAME_CHARS || !isLocale(locale)) return aiProblem("invalid");

    let databaseFailed = false;
    const search = async (query: string) => {
      try {
        // Counted also when the user pays for the AI: the key of the database is ours.
        if ((await takeRequest("food_name")) !== "ok") throw new Error("the limit of the day");
        return await searchUsda(query);
      } catch (e) {
        console.error("Food search failed:", e);
        databaseFailed = true;
        // Counts as a failure of the service, so the request of the user is given back.
        throw new AiError("unavailable");
      }
    };

    const translateAndSearch = async (connection: Connection): Promise<FoundFoods> => {
      const askOnce = (content: string) => ask(connection, { turns: [{ role: "user", content }], temperature: 0 });
      const query = parseEnglish(await askOnce(toEnglishPrompt(name)));
      if (!query) throw new AiError("unavailable");
      const foods = await search(query);
      if (foods.length === 0) return { status: "done", translated: true, foods };
      // The rows are already here, so a failed choice only leaves them in English.
      const choice = await askOnce(choosePrompt(name, foods, locale)).catch(() => "");
      return { status: "done", translated: true, foods: parseChoice(choice, foods) ?? foods.slice(0, MAX_FOUND) };
    };

    try {
      const response = await withAi(translateAndSearch);
      if (response.ok) return response;
    } catch (e) {
      // The key of the database is for people of the app only.
      if (!(e instanceof AiError) || e.problem === "signed_out") throw e;
    }
    if (databaseFailed) return answer({ status: "busy" });

    // No AI: not set up, or out of requests for today.
    if (!parseEnglish(name)) return answer({ status: "done", translated: false, foods: [] });
    try {
      return answer({ status: "done", translated: false, foods: (await search(name)).slice(0, MAX_FOUND) });
    } catch {
      return answer({ status: "busy" });
    }
  });
}
