import { connection } from "next/server";
import { InvitesView } from "@/components/account/invites-view";
import { OPERATOR } from "@/content/privacy/operator";

export default async function Page() {
  await connection();
  return <InvitesView policyReady={Boolean(OPERATOR.name && OPERATOR.email)} />;
}
