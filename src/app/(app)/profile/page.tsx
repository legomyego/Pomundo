import { connection } from "next/server";
import { getTranslations } from "next-intl/server";
import { AccountCard } from "@/components/profile/account-card";
import { SignInForm } from "@/components/profile/sign-in-form";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { createClient } from "@/lib/supabase/server";

export default async function ProfilePage() {
  await connection(); // the page depends on who is signed in
  const t = await getTranslations();

  return (
    <section className="space-y-4">
      <h1 className="text-2xl font-semibold">{t("profile.title")}</h1>
      {isSupabaseConfigured() ? <Account /> : <p className="text-muted-foreground">{t("auth.notConfigured")}</p>}
    </section>
  );
}

async function Account() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  if (!data) return <SignInForm />;
  return <AccountCard userId={data.claims.sub} email={data.claims.email ?? ""} />;
}
