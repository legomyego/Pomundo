import { getTranslations } from "next-intl/server";
import { signOut } from "@/app/(app)/profile/actions";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { SyncStatus } from "@/components/sync/sync-status";
import { createClient } from "@/lib/supabase/server";

/** Signed-in user, with daily targets read from the database. */
export async function AccountCard({ userId, email }: { userId: string; email: string }) {
  const t = await getTranslations("auth");
  const supabase = await createClient();
  const { data: profile, error } = await supabase
    .from("profiles")
    .select("kcal_target, protein_target_g, fat_target_g, carbs_target_g")
    .eq("user_id", userId)
    .maybeSingle();
  if (error) console.error("Loading the profile failed:", error.code, error.message);

  let targets: string;
  if (error) targets = t("databaseError");
  else if (!profile) targets = t("noProfile");
  else if (profile.kcal_target === null) targets = t("noTargets");
  else
    targets = t("targets", {
      kcal: profile.kcal_target,
      protein: profile.protein_target_g ?? 0,
      fat: profile.fat_target_g ?? 0,
      carbs: profile.carbs_target_g ?? 0,
    });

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
        <p className={error || !profile ? "text-destructive" : "text-muted-foreground"}>{targets}</p>
        <SyncStatus className="pt-2" />
      </CardContent>
    </Card>
  );
}
