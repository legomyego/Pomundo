import { cookies } from "next/headers";
import { getRequestConfig } from "next-intl/server";
import { LOCALE_COOKIE, toLocale } from "./locales";

// The language is chosen on the Profile screen and kept in a cookie, so each device has its own.
export default getRequestConfig(async () => {
  const locale = toLocale((await cookies()).get(LOCALE_COOKIE)?.value);
  return {
    locale,
    timeZone: "Europe/Riga",
    messages: (await import(`../../messages/${locale}.json`)).default,
  };
});
