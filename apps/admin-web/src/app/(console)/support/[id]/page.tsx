import type { Metadata } from "next";

import { NoAccess } from "@/components/StateViews";
import { SupportThread } from "@/components/support/SupportThread";
import { currentMe } from "@/lib/server/page";
import { canReadSupport } from "@/lib/support";

export const metadata: Metadata = { title: "Support conversation" };

export default async function SupportConversationPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const me = await currentMe();
  if (!canReadSupport(me.roles)) return <NoAccess area="Support" />;
  return <SupportThread ticketId={id} />;
}
