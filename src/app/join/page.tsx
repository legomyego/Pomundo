import { getTranslations } from "next-intl/server";
import { JoinView } from "@/components/account/join-view";
import { StartPage } from "@/components/account/start-page";

export default async function Page() {
  const t = await getTranslations("join");
  return (
    <StartPage title={t("title")}>
      <JoinView />
    </StartPage>
  );
}
