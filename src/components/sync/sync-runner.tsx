"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { removeOldDrafts } from "@/lib/drafts";
import { useAppData } from "@/lib/store/store";
import { requestSync, startSync } from "@/lib/store/sync";
import { refreshConversations, startTalk } from "@/lib/talk/conversations";

/** Keeps the browser copy and the database in sync while the app is open. Renders nothing. */
export function SyncRunner() {
  const pathname = usePathname();
  const data = useAppData();
  const ownerId = data?.ownerId;
  const people = data?.people?.length;
  useEffect(() => startSync(), []);
  useEffect(() => removeOldDrafts(), []);
  useEffect(() => void requestSync(), [pathname]);
  useEffect(() => startTalk(), []);
  // Also when somebody has come to the family or left it.
  useEffect(() => void refreshConversations(), [ownerId, people]);
  return null;
}
