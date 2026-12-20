import { getTranslations } from "next-intl/server";
import { PlaceholderPage } from "@/components/layout/placeholder-page";

export default async function ProfilePage() {
  const t = await getTranslations("profile");
  return <PlaceholderPage title={t("title")} />;
}
