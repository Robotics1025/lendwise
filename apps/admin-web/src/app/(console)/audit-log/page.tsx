import { permanentRedirect } from "next/navigation";

/** The audit log moved under Settings; a link to one account's entries keeps its filter. */
export default async function AuditLogPage({ searchParams }: { searchParams: Promise<{ account?: string }> }) {
  const { account } = await searchParams;
  permanentRedirect(typeof account === "string" && account ? `/settings/audit-log?account=${encodeURIComponent(account.slice(0, 64))}` : "/settings/audit-log");
}
