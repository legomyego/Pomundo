import { fetchPage, PageError, parsePageUrl } from "@/lib/recipes/fetch-page";
import { parseRecipePage } from "@/lib/recipes/page";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { createClient } from "@/lib/supabase/server";

/** Reads the recipe from a page of another site: the browser is not allowed to open it itself. */
export async function GET(request: Request) {
  // Only for people of the app, so that it does not open pages for anybody else.
  if (isSupabaseConfigured()) {
    const { data } = await (await createClient()).auth.getClaims();
    if (!data) return Response.json({ error: "signed_out" }, { status: 401 });
  }
  const url = parsePageUrl(new URL(request.url).searchParams.get("url") ?? "");
  if (!url) return Response.json({ error: "invalid" }, { status: 400 });
  try {
    const recipe = parseRecipePage(await fetchPage(url));
    return recipe ? Response.json(recipe) : Response.json({ error: "no_recipe" }, { status: 404 });
  } catch (e) {
    const reason = e instanceof PageError ? e.reason : "unavailable";
    return Response.json({ error: reason }, { status: reason === "invalid" ? 400 : 502 });
  }
}
