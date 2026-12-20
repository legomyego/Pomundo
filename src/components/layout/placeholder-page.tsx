import { getTranslations } from "next-intl/server";

export async function PlaceholderPage({ title }: { title: string }) {
  const t = await getTranslations("placeholder");
  return (
    <section className="space-y-2">
      <h1 className="text-2xl font-semibold">{title}</h1>
      <p className="text-muted-foreground">{t("soon")}</p>
    </section>
  );
}
