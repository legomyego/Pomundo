/** Languages of the interface in the order of the menu, each with messages/<code>.json. */
export const LOCALES = { en: "English", lv: "Latviešu", ru: "Русский" } as const;
export type Locale = keyof typeof LOCALES;

const DEFAULT_LOCALE: Locale = "en";
export const LOCALE_COOKIE = "NEXT_LOCALE";

export function toLocale(value: string | undefined): Locale {
  return value && value in LOCALES ? (value as Locale) : DEFAULT_LOCALE;
}
