import { getTranslations } from "next-intl/server";
import { PlaceholderPage } from "@/components/layout/placeholder-page";

export default async function ShoppingPage() {
  const t = await getTranslations("shopping");
  return <PlaceholderPage title={t("title")} />;
}
