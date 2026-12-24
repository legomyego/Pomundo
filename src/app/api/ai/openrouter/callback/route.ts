import { cookies } from "next/headers";
import { NextResponse, type NextRequest } from "next/server";
import { requireUser, saveOwn } from "@/lib/ai/server";
import { MODELS } from "@/lib/ai/types";
import { OPENROUTER_COOKIE } from "../cookie";

/** OpenRouter sends the user here with a code, which is changed for a key of the user's account. */
export async function GET(request: NextRequest) {
  const back = (result: "connected" | "failed") =>
    NextResponse.redirect(new URL(`/profile?ai=${result}`, request.nextUrl.origin));

  const jar = await cookies();
  const [state, verifier] = (jar.get(OPENROUTER_COOKIE)?.value ?? "").split(".");
  jar.delete({ name: OPENROUTER_COOKIE, path: "/api/ai/openrouter" });
  const query = request.nextUrl.searchParams;
  const code = query.get("code");
  if (!code || !verifier || query.get("state") !== state) return back("failed");

  try {
    const session = await requireUser();
    const response = await fetch("https://openrouter.ai/api/v1/auth/keys", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ code, code_verifier: verifier, code_challenge_method: "S256" }),
      signal: AbortSignal.timeout(15_000),
    });
    const { key } = (await response.json()) as { key?: string };
    if (!response.ok || !key) throw new Error(`OpenRouter answered ${response.status}`);
    await saveOwn(session, "openrouter", MODELS.openrouter[0], key);
    return back("connected");
  } catch (e) {
    console.error("Connecting OpenRouter failed:", e);
    return back("failed");
  }
}
