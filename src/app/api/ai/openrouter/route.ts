import { createHash, randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { NextResponse, type NextRequest } from "next/server";
import { canKeepKeys } from "@/lib/ai/secret";
import { requireUser } from "@/lib/ai/server";
import { OPENROUTER_COOKIE } from "./cookie";

/** Sends the user to OpenRouter to allow the connection (OAuth with PKCE). They come back to ./callback. */
export async function GET(request: NextRequest) {
  try {
    await requireUser();
    if (!canKeepKeys()) throw new Error("No secret to encrypt with");
  } catch {
    return NextResponse.redirect(new URL("/profile?ai=failed", request.nextUrl.origin));
  }
  const verifier = randomBytes(32).toString("base64url");
  const state = randomBytes(16).toString("base64url");
  (await cookies()).set(OPENROUTER_COOKIE, `${state}.${verifier}`, {
    httpOnly: true,
    secure: request.nextUrl.protocol === "https:",
    sameSite: "lax", // It has to come along when OpenRouter sends the user back.
    path: "/api/ai/openrouter",
    maxAge: 10 * 60,
  });
  const url = new URL("https://openrouter.ai/auth");
  url.search = new URLSearchParams({
    callback_url: new URL("/api/ai/openrouter/callback", request.nextUrl.origin).href,
    code_challenge: createHash("sha256").update(verifier).digest("base64url"),
    code_challenge_method: "S256",
    state,
  }).toString();
  return NextResponse.redirect(url);
}
