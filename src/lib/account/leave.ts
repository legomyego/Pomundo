"use client";

import { signOut } from "@/app/(app)/profile/actions";
import { unsubscribe } from "@/lib/reminders/push";
import { STORAGE_KEY as DATA_KEY, putAside } from "@/lib/store/store";
import { syncNow } from "@/lib/store/sync";
import { createClient } from "@/lib/supabase/client";
import { THEME_KEY } from "@/lib/theme-script";

// Signing out and deleting the account. Both end with a full load of the page: everything kept in memory goes too.

/** Pages opened before may hold the address of the account. The files of the app itself stay. */
async function forgetPages() {
  try {
    const names = await caches.keys();
    await Promise.all(names.filter((n) => /pages|apis|others/.test(n)).map((n) => caches.delete(n)));
  } catch {
    // No cache in this browser.
  }
}

/** The diary leaves this device. What could not be saved waits here for the next sign-in of the same account. */
export async function leaveDevice(): Promise<void> {
  await syncNow();
  await unsubscribe().catch(() => {}); // The next person here must not get these reminders.
  await signOut();
  putAside();
  await forgetPages();
  window.location.replace("/welcome");
}

/** Everything the database has about the user, as a file. */
export async function exportData(): Promise<void> {
  await syncNow();
  const { data, error } = await createClient().rpc("export_my_data");
  if (error) throw error;
  const name = `pomona-${new Date().toISOString().slice(0, 10)}.json`;
  const file = new File([JSON.stringify(data, null, 2)], name, { type: "application/json" });
  // An app on the Home Screen of an iPhone cannot download, but it can share.
  if ((navigator as Navigator & { standalone?: boolean }).standalone && navigator.canShare?.({ files: [file] })) {
    await navigator.share({ files: [file] }).catch((e: Error) => {
      if (e.name !== "AbortError") throw e;
    });
    return;
  }
  const link = document.createElement("a");
  link.href = URL.createObjectURL(file);
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
}

/** There is no way back. */
export async function deleteAccount(userId: string): Promise<void> {
  const { error } = await createClient().rpc("delete_my_account");
  if (error) throw error;
  await unsubscribe().catch(() => {});
  await signOut().catch(() => {});
  await forgetPages();
  try {
    for (const key of Object.keys(window.localStorage)) {
      const ofOthers = key.startsWith(`${DATA_KEY}:`) && !key.endsWith(userId);
      if (key.startsWith("pomona:") && key !== THEME_KEY && !ofOthers) window.localStorage.removeItem(key);
    }
  } catch {
    // Blocked storage has nothing in it.
  }
  window.location.replace("/welcome#deleted");
}
