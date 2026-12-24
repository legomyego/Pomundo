"use server";

import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { LOCALE_COOKIE, toLocale, type Locale } from "./locales";

const YEAR = 365 * 24 * 60 * 60;

export async function setLocale(locale: Locale): Promise<void> {
  (await cookies()).set(LOCALE_COOKIE, toLocale(locale), { maxAge: YEAR, sameSite: "lax" });
  revalidatePath("/", "layout");
}
