import { getTranslations } from "next-intl/server";
import { signOut } from "@/app/(app)/profile/actions";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { SyncStatus } from "@/components/sync/sync-status";
import { createClient } from "@/lib/supabase/server";

/** Signed-in user, with a check that the database answers. */
export async function AccountCard({ userId, email }: { userId: string; email: string }) {
  const t = await getTranslations("auth");
  const supabase = await createClient();
  const { data: profile, error } = await supabase
    .from("profiles")
    .select("user_id")
    .eq("user_id", userId)
    .maybeSingle();
  if (error) console.error("Loading the profile failed:", error.code, error.message);
  const problem = error ? t("databaseError") : !profile ? t("noProfile") : null;

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("account")}</CardTitle>
        <form action={signOut}>
          <Button type="submit" variant="outline" size="sm">
            {t("signOut")}
          </Button>
        </form>
      </CardHeader>
      <CardContent className="space-y-1 text-sm">
        <p className="break-all">{email}</p>
        {problem && <p className="text-destructive">{problem}</p>}
        <SyncStatus className="pt-2" />
      </CardContent>
    </Card>
  );
}
