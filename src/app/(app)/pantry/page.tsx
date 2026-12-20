import { getTranslations } from "next-intl/server";
import { PlaceholderPage } from "@/components/layout/placeholder-page";

export default async function PantryPage() {
  const t = await getTranslations("pantry");
  return <PlaceholderPage title={t("title")} />;
}
