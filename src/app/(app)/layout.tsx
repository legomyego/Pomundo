import { BottomNav } from "@/components/layout/bottom-nav";
import { SyncRunner } from "@/components/sync/sync-runner";

export default function AppLayout({ children }: LayoutProps<"/">) {
  return (
    <>
      <main className="mx-auto w-full max-w-md px-4 pt-[max(1rem,env(safe-area-inset-top))] pb-24">{children}</main>
      <BottomNav />
      <SyncRunner />
    </>
  );
}
