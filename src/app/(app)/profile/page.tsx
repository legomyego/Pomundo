import Link from "next/link";
import { connection } from "next/server";
import { getTranslations } from "next-intl/server";
import { DataCard } from "@/components/account/data-card";
import { SignInCard } from "@/components/account/sign-in-card";
import { AiCard } from "@/components/ai/ai-card";
import { SectionHeader } from "@/components/layout/section-header";
import { AccountCard } from "@/components/profile/account-card";
import { GoalsCard } from "@/components/profile/goals-card";
import { ProblemsCard } from "@/components/problems/problems-card";
import { Button } from "@/components/ui/button";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { createClient } from "@/lib/supabase/server";

export default async function ProfilePage() {
  await connection(); // the page depends on who is signed in
  const t = await getTranslations();

  return (
    <section className="space-y-4">
      <SectionHeader title={t("profile.title")} />
      {isSupabaseConfigured() ? <Account /> : <p className="text-muted-foreground">{t("auth.notConfigured")}</p>}
      <GoalsCard />
      <AiCard />
      <Button asChild variant="outline" className="w-full">
        <Link href="/profile/import">{t("import.title")}</Link>
      </Button>
      {isSupabaseConfigured() && <ProblemsCard />}
      {isSupabaseConfigured() && <DataCard />}
    </section>
  );
}

async function Account() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  if (!data) return <SignInCard />;
  return <AccountCard userId={data.claims.sub} email={data.claims.email ?? ""} />;
}
