import { getTranslations } from "next-intl/server";
import { StartPage } from "@/components/account/start-page";
import { WelcomeView } from "@/components/account/welcome-view";

export default async function Page({ searchParams }: PageProps<"/welcome">) {
  const t = await getTranslations("app");
  const { problem } = await searchParams;
  return (
    <StartPage title={t("name")}>
      <WelcomeView problem={problem === "not_invited" || problem === "failed" ? problem : null} />
    </StartPage>
  );
}
