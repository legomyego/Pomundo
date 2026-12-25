import { normalizeBarcode } from "@/lib/foods/barcode";
import { lookupOpenFoodFacts, OpenFoodFactsError } from "@/lib/foods/open-food-facts";
import { takeRequest } from "@/lib/limits";

/** Goes through our server because browsers can't set the User-Agent that Open Food Facts asks for. */
export async function GET(_request: Request, ctx: RouteContext<"/api/foods/barcode/[code]">) {
  const code = normalizeBarcode((await ctx.params).code);
  if (!code) return Response.json({ error: "invalid_code" }, { status: 400 });

  const allowed = await takeRequest("barcode");
  if (allowed !== "ok") return Response.json({ error: allowed }, { status: allowed === "limit" ? 429 : 401 });

  try {
    return Response.json(await lookupOpenFoodFacts(code));
  } catch (e) {
    const busy = e instanceof OpenFoodFactsError && e.reason === "busy";
    return Response.json({ error: busy ? "busy" : "unavailable" }, { status: busy ? 503 : 502 });
  }
}
