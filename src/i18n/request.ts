import { getRequestConfig } from "next-intl/server";

// Russian only for now. Latvian and English will be added as messages/lv.json
// and messages/en.json; the locale will then come from the user's profile or a cookie.
export const defaultLocale = "ru";

export default getRequestConfig(async () => {
  const locale = defaultLocale;
  return {
    locale,
    timeZone: "Europe/Riga",
    messages: (await import(`../../messages/${locale}.json`)).default,
  };
});
