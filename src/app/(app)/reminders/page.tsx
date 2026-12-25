import { getTranslations } from "next-intl/server";
import { SectionHeader } from "@/components/layout/section-header";
import { RemindersCard } from "@/components/reminders/reminders-card";

export default async function RemindersPage() {
  const t = await getTranslations("reminders");
  return (
    <section className="space-y-4">
      <SectionHeader title={t("title")} />
      <RemindersCard />
    </section>
  );
}
