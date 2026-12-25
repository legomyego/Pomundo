import { AppGate } from "@/components/account/app-gate";
import { SyncRunner } from "@/components/sync/sync-runner";

export default function AppLayout({ children }: LayoutProps<"/">) {
  return (
    <>
      <AppGate>{children}</AppGate>
      <SyncRunner />
    </>
  );
}
