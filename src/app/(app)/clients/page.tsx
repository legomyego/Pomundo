import { redirect } from "next/navigation";
import { ClientPlan } from "@/components/trainer/client-plan";

export default async function ClientsPage({ searchParams }: PageProps<"/clients">) {
  const { id } = await searchParams;
  if (typeof id !== "string") redirect("/profile");
  return <ClientPlan clientId={id} />;
}
