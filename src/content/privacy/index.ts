import "server-only";
import type { Locale } from "@/i18n/locales";
import { en } from "./en";
import { lv } from "./lv";
import { ru } from "./ru";
import type { PrivacyText } from "./types";

// After a change of the meaning, change PRIVACY_VERSION in src/lib/account/privacy.ts too.
export const PRIVACY_TEXTS: Record<Locale, PrivacyText> = { ru, lv, en };
