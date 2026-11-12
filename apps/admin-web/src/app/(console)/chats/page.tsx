import type { Metadata } from "next";

import { ChatInbox } from "@/components/chats/ChatInbox";
import { NoAccessState } from "@/components/pages/NoAccessState";
import { currentMe } from "@/lib/server/page";
import { canReadSupport, SUPPORT_STATUSES } from "@/lib/support";
import { isOneOf } from "@/lib/views";

export const metadata: Metadata = { title: "Chats" };

export default async function ChatsPage({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  const [me, query] = await Promise.all([currentMe(), searchParams]);
  if (!canReadSupport(me.roles)) return <NoAccessState area="Chats" />;
  const status = isOneOf(SUPPORT_STATUSES, query.status) ? query.status : "open";
  return <ChatInbox key={status} status={status} />;
}
