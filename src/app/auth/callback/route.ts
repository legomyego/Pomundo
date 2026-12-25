import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";

/** Google, through Supabase, sends the user back here with a code or an error. */
export async function GET(request: NextRequest) {
  const { origin, searchParams } = request.nextUrl;
  const go = (path: string) => NextResponse.redirect(new URL(path, origin));

  const code = searchParams.get("code");
  if (!code) {
    if (searchParams.get("error") === "access_denied") return go("/welcome"); // The person changed their mind.
    const reason = searchParams.get("error_description") ?? "";
    // handle_new_user() in the database lets in only those who are invited, and Supabase says just this about it.
    const notInvited = /saving new user/i.test(reason);
    if (!notInvited) console.error("Google sign-in failed:", searchParams.get("error_code"), reason);
    return go(`/welcome?problem=${notInvited ? "not_invited" : "failed"}`);
  }

  // The secret of the browser that started the sign-in. Without it the code belongs to another window.
  const started = request.cookies.getAll().some((c) => c.name.includes("code-verifier") && c.value);
  if (started) {
    const { error } = await (await createClient()).auth.exchangeCodeForSession(code);
    if (!error) return go("/");
    console.error("Google sign-in failed:", error.code, error.message);
  }
  return go(`/auth/code#${encodeURIComponent(code)}`);
}
