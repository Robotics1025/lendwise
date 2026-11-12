import type { Metadata } from "next";

import { NoAccess } from "@/components/StateViews";
import { SupportInbox } from "@/components/support/SupportInbox";
import { currentMe } from "@/lib/server/page";
import { canReadSupport } from "@/lib/support";
import { isOneOf } from "@/lib/views";

export const metadata: Metadata = { title: "Support" };

const STATUSES = ["open", "answered", "closed"] as const;

export default async function SupportPage({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  const me = await currentMe();
  if (!canReadSupport(me.roles)) return <NoAccess area="Support" />;
  const raw = (await searchParams).status;
  return <SupportInbox status={isOneOf(STATUSES, raw) ? raw : "open"} />;
}
