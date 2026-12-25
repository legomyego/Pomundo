import { getTranslations } from "next-intl/server";
import { CodeView } from "@/components/account/code-view";
import { StartPage } from "@/components/account/start-page";

export default async function Page() {
  const t = await getTranslations("signInCode");
  return (
    <StartPage title={t("title")}>
      <CodeView />
    </StartPage>
  );
}
