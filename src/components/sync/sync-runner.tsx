"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { removeOldDrafts } from "@/lib/drafts";
import { requestSync, startSync } from "@/lib/store/sync";

/** Keeps the browser copy and the database in sync while the app is open. Renders nothing. */
export function SyncRunner() {
  const pathname = usePathname();
  useEffect(() => startSync(), []);
  useEffect(() => removeOldDrafts(), []);
  useEffect(() => void requestSync(), [pathname]);
  return null;
}
