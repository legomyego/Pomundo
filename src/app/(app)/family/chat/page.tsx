import { redirect } from "next/navigation";
import { ConversationView } from "@/components/talk/conversation-view";

export default async function ConversationPage({ searchParams }: PageProps<"/family/chat">) {
  const { c } = await searchParams;
  if (typeof c !== "string") redirect("/family");
  return <ConversationView id={c} />;
}
