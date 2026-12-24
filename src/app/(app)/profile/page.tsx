import Link from "next/link";
import { connection } from "next/server";
import { getTranslations } from "next-intl/server";
import { AiCard } from "@/components/ai/ai-card";
import { HouseholdCard } from "@/components/household/household-card";
import { AccountCard } from "@/components/profile/account-card";
import { GoalsCard } from "@/components/profile/goals-card";
import { LanguageCard } from "@/components/profile/language-card";
import { SignInForm } from "@/components/profile/sign-in-form";
import { RemindersCard } from "@/components/reminders/reminders-card";
import { TrainerCard } from "@/components/trainer/trainer-card";
import { Button } from "@/components/ui/button";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { createClient } from "@/lib/supabase/server";

export default async function ProfilePage() {
  await connection(); // the page depends on who is signed in
  const t = await getTranslations();

  return (
    <section className="space-y-4">
      <h1 className="text-2xl font-semibold">{t("profile.title")}</h1>
      {isSupabaseConfigured() ? <Account /> : <p className="text-muted-foreground">{t("auth.notConfigured")}</p>}
      <GoalsCard />
      <LanguageCard />
      <AiCard />
      <RemindersCard />
      <HouseholdCard />
      <TrainerCard />
      <Button asChild variant="outline" className="w-full">
        <Link href="/profile/import">{t("import.title")}</Link>
      </Button>
    </section>
  );
}

async function Account() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  if (!data) return <SignInForm />;
  return <AccountCard userId={data.claims.sub} email={data.claims.email ?? ""} />;
}
