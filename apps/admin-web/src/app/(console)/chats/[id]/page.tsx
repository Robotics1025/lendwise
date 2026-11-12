import type { Metadata } from "next";

import { ChatThread } from "@/components/chats/ChatThread";
import { NoAccessState } from "@/components/pages/NoAccessState";
import { currentMe } from "@/lib/server/page";
import { canReadSupport } from "@/lib/support";

export const metadata: Metadata = { title: "Chat" };

export default async function ChatPage({ params }: { params: Promise<{ id: string }> }) {
  const [{ id }, me] = await Promise.all([params, currentMe()]);
  if (!canReadSupport(me.roles)) return <NoAccessState area="Chats" />;
  return <ChatThread ticketId={id} />;
}
