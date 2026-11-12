import type { Metadata } from "next";

import { AuditLog } from "@/components/audit/AuditLog";
import { NoAccess } from "@/components/StateViews";
import { canReadAuditLog } from "@/lib/servicing";
import { currentMe } from "@/lib/server/page";

export const metadata: Metadata = { title: "Audit log" };

export default async function AuditLogPage({ searchParams }: { searchParams: Promise<{ account?: string }> }) {
  const me = await currentMe();
  if (!canReadAuditLog(me.roles)) return <NoAccess area="Audit log" />;
  const account = (await searchParams).account;
  return <AuditLog initialAccount={typeof account === "string" ? account.slice(0, 64) : ""} />;
}
