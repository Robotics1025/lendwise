import type { Metadata } from "next";

import { LoanList } from "@/components/loans/LoanList";
import { NoAccess } from "@/components/StateViews";
import { LOAN_FILTERS, canReadLoans } from "@/lib/servicing";
import { currentMe } from "@/lib/server/page";
import { isOneOf } from "@/lib/views";

export const metadata: Metadata = { title: "Loans" };

export default async function LoansPage({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  const me = await currentMe();
  if (!canReadLoans(me.roles)) return <NoAccess area="Loans" />;
  const raw = (await searchParams).status;
  return <LoanList initialFilter={isOneOf(LOAN_FILTERS, raw) ? raw : "all"} />;
}
