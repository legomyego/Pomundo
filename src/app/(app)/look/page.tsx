import { getTranslations } from "next-intl/server";
import { SectionHeader } from "@/components/layout/section-header";
import { LanguageCard } from "@/components/profile/language-card";
import { ThemeCard } from "@/components/profile/theme-card";

export default async function LookPage() {
  const t = await getTranslations("look");
  return (
    <section className="space-y-4">
      <SectionHeader title={t("title")} />
      <h2 className="text-muted-foreground px-1 text-sm font-medium">{t("theme")}</h2>
      <ThemeCard />
      <LanguageCard />
    </section>
  );
}
