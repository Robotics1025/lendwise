import type { Metadata } from "next";

import { NoAccess } from "@/components/app/NoAccess";
import { LoanDetail } from "@/components/loans/LoanDetail";
import { canReadLoans } from "@/lib/servicing";
import { currentMe } from "@/lib/server/page";

export const metadata: Metadata = { title: "Loan" };

export default async function LoanDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const me = await currentMe();
  if (!canReadLoans(me.roles)) return <NoAccess area="Loans" />;
  return <LoanDetail loanId={id} />;
}
