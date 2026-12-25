import "server-only";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { createClient } from "@/lib/supabase/server";

/** The numbers are in take_request() in supabase/migrations/20261225190000_registration.sql. */
type Kind = "recipe_page" | "barcode" | "food_name";

/**
 * Takes one of the requests a person has for a day. Our server asks other sites on their behalf,
 * and these must not get a flood from it.
 */
export async function takeRequest(kind: Kind): Promise<"ok" | "signed_out" | "limit"> {
  if (!isSupabaseConfigured()) return "ok"; // Development without a database.
  const db = await createClient();
  const { data: auth } = await db.auth.getClaims();
  if (!auth) return "signed_out";
  const { data, error } = await db.rpc("take_request", { p_kind: kind });
  if (!error) return data === true ? "ok" : "limit";
  if (error.code === "PGRST202") return "ok"; // The migration has not been run yet.
  console.error("Counting requests failed:", error.code, error.message);
  return "limit"; // A deleted account ends up here too, while its last token is still good.
}
