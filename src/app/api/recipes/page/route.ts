import { takeRequest } from "@/lib/limits";
import { fetchPage, PageError, parsePageUrl } from "@/lib/recipes/fetch-page";
import { parseRecipePage } from "@/lib/recipes/page";

/** Reads the recipe from a page of another site: the browser is not allowed to open it itself. */
export async function GET(request: Request) {
  const url = parsePageUrl(new URL(request.url).searchParams.get("url") ?? "");
  if (!url) return Response.json({ error: "invalid" }, { status: 400 });
  // Only for people of the app, so that it does not open pages for anybody else.
  const allowed = await takeRequest("recipe_page");
  if (allowed !== "ok") return Response.json({ error: allowed }, { status: allowed === "limit" ? 429 : 401 });
  try {
    const recipe = parseRecipePage(await fetchPage(url));
    return recipe ? Response.json(recipe) : Response.json({ error: "no_recipe" }, { status: 404 });
  } catch (e) {
    const reason = e instanceof PageError ? e.reason : "unavailable";
    return Response.json({ error: reason }, { status: reason === "invalid" ? 400 : 502 });
  }
}
