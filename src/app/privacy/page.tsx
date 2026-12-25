import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { getLocale, getTranslations } from "next-intl/server";
import { PRIVACY_TEXTS } from "@/content/privacy";
import { OPERATOR } from "@/content/privacy/operator";
import { toLocale } from "@/i18n/locales";
import { PRIVACY_VERSION } from "@/lib/account/privacy";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("account"))("privacy") };
}

/** Open to everybody: Google and guests have to be able to read it before the registration. */
export default async function PrivacyPage() {
  await connection();
  const t = await getTranslations("account");
  const text = PRIVACY_TEXTS[toLocale(await getLocale())];
  const operator = OPERATOR.name && OPERATOR.email ? `${OPERATOR.name}, ${OPERATOR.email}` : text.unknown;
  return (
    <main className="mx-auto w-full max-w-md space-y-5 px-4 pt-[max(1.5rem,env(safe-area-inset-top))] pb-10">
      <header className="space-y-1">
        <h1 className="text-2xl leading-tight font-bold">{t("privacy")}</h1>
        <p className="text-muted-foreground text-sm">{PRIVACY_VERSION}</p>
      </header>
      {text.sections.map(({ title, lines }) => (
        <section key={title} className="space-y-2 text-sm">
          <h2 className="text-base font-semibold">{title}</h2>
          {lines.map((line) => (
            <p key={line}>{line.replace("{operator}", operator)}</p>
          ))}
        </section>
      ))}
      <p className="text-sm">
        <Link href="/" className="text-primary underline underline-offset-4">
          {t("open")}
        </Link>
      </p>
    </main>
  );
}
