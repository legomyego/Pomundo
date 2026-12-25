"use server";

import { revalidatePath } from "next/cache";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { createClient } from "@/lib/supabase/server";

export type SignInState = { error: "invalid" | "failed" | null; email: string };

export async function signIn(_prev: SignInState, formData: FormData): Promise<SignInState> {
  const email = String(formData.get("email") ?? "").trim();
  const password = String(formData.get("password") ?? "");
  if (!email || !password) return { error: "invalid", email };
  if (!isSupabaseConfigured()) return { error: "failed", email };

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) {
    if (error.code === "invalid_credentials") return { error: "invalid", email };
    console.error("Supabase sign-in failed:", error.code ?? error.name, error.message);
    return { error: "failed", email };
  }

  revalidatePath("/", "layout");
  return { error: null, email };
}

/** Only the session. The app calls it through leaveDevice() in src/lib/account/leave.ts. */
export async function signOut(): Promise<void> {
  const supabase = await createClient();
  // This device only: the phone stays signed in when you sign out on the computer.
  await supabase.auth.signOut({ scope: "local" });
  revalidatePath("/", "layout");
}
