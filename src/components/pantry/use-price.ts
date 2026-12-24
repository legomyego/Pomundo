"use client";

import { useFormatter } from "next-intl";

/** 1240 → "12,40 €" */
export function usePrice(): (cents: number) => string {
  const format = useFormatter();
  return (cents) => format.number(cents / 100, { style: "currency", currency: "EUR" });
}
