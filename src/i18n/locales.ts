/** Languages of the interface, each with messages/<code>.json. */
export const LOCALES = { ru: "Русский", lv: "Latviešu", en: "English" } as const;
export type Locale = keyof typeof LOCALES;

export const DEFAULT_LOCALE: Locale = "ru";
export const LOCALE_COOKIE = "NEXT_LOCALE";

export function toLocale(value: string | undefined): Locale {
  return value && value in LOCALES ? (value as Locale) : DEFAULT_LOCALE;
}
