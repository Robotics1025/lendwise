import type { Metadata } from "next";

import { LoanPage } from "@/components/loans/LoanPage";
import { NoAccess } from "@/components/StateViews";
import { canReadLoans } from "@/lib/servicing";
import { currentMe } from "@/lib/server/page";

export const metadata: Metadata = { title: "Loan" };

export default async function LoanDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const me = await currentMe();
  if (!canReadLoans(me.roles)) return <NoAccess area="Loans" />;
  return <LoanPage loanId={id} />;
}
