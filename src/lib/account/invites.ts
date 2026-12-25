"use client";

import { createClient } from "@/lib/supabase/client";

export type SignupInvite = {
  code: string;
  note: string;
  /** What the guest typed. null = the link has not been used yet. */
  email: string | null;
  expires_at: string;
  used_at: string | null;
};

async function call<T>(name: string, args = {}): Promise<T> {
  const { data, error } = await createClient().rpc(name, args);
  if (error) throw error;
  return data as T;
}

export const listInvites = () => call<SignupInvite[]>("signup_invites");
export const createInvite = (note: string) => call<string>("create_signup_invite", { p_note: note });
export const deleteInvite = (code: string) => call<void>("delete_signup_invite", { p_code: code });

/** After #, so that the code does not get into the logs of the server. */
export const inviteLink = (code: string) => `${window.location.origin}/join#${code}`;

/** Lets the address register. */
export async function claimInvite(code: string, email: string): Promise<"ok" | "no_code" | "bad_email" | "failed"> {
  const { error } = await createClient().rpc("claim_signup_invite", { p_code: code, p_email: email });
  if (!error) return "ok";
  if (error.code === "PT404") return "no_code";
  if (error.code === "22023") return "bad_email";
  console.error("The invitation was not accepted:", error.code, error.message);
  return "failed";
}
