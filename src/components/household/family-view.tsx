"use client";

import { useTranslations } from "next-intl";
import { HouseholdCard } from "@/components/household/household-card";
import { NeedsAccount } from "@/components/layout/needs-account";
import { SectionHeader } from "@/components/layout/section-header";
import { ConversationList } from "@/components/talk/conversation-list";
import { TrainerCard } from "@/components/trainer/trainer-card";
import { useAppData } from "@/lib/store/store";
import { useSyncStatus } from "@/lib/store/sync";

/** People the user shares something with. Both cards need an account. */
export function FamilyView() {
  const t = useTranslations("sections");
  const data = useAppData();
  const status = useSyncStatus();
  return (
    <section className="space-y-4">
      <SectionHeader title={t("family")} />
      {data && (!data.people || status === "signed_out") ? (
        <NeedsAccount />
      ) : (
        <>
          <ConversationList />
          <HouseholdCard />
          <TrainerCard />
        </>
      )}
    </section>
  );
}
