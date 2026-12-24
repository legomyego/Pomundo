"use client";

import { createClient } from "@/lib/supabase/client";
import { getData } from "@/lib/store/store";
import { syncNow } from "@/lib/store/sync";

// Families and trainers are agreed on in the database itself, so this needs a connection.

/** no_code = there is no such invitation, not_synced = something is not saved to the database yet. */
export type SharingProblem = "no_code" | "not_synced" | "failed";

export class SharingError extends Error {
  constructor(readonly reason: SharingProblem) {
    super(reason);
  }
}

export async function callDatabase<T>(name: string, args: Record<string, unknown> = {}): Promise<T> {
  const { data, error } = await createClient().rpc(name, args);
  if (error) throw new SharingError(error.code === "PT404" ? "no_code" : "failed");
  return data as T;
}

export const createInvite = (kind: "household" | "trainer") => callDatabase<string>("create_invite", { p_kind: kind });

/** Moving the stock would leave unsaved changes without their items, so they have to be saved first. */
async function moveHome(name: string, args: Record<string, unknown>): Promise<void> {
  await syncNow();
  if (getData().outbox.length > 0) throw new SharingError("not_synced");
  await callDatabase(name, args);
  await syncNow();
}

export const joinHousehold = (code: string) => moveHome("join_household", { p_code: code });

/** Without an id the user leaves; the owner can also remove somebody else. */
export const leaveHousehold = (userId?: string) => moveHome("leave_household", { p_user: userId ?? null });
