import type { Metadata } from "next";

import { NoAccess } from "@/components/app/NoAccess";
import { LoansView } from "@/components/loans/LoansView";
import { LOANS_TABS } from "@/lib/loans";
import { LOAN_FILTERS, PAYMENT_KINDS, canReadLoans } from "@/lib/servicing";
import { currentMe } from "@/lib/server/page";
import { isOneOf } from "@/lib/views";

export const metadata: Metadata = { title: "Loans" };

type Query = { tab?: string; status?: string; kind?: string };

export default async function LoansPage({ searchParams }: { searchParams: Promise<Query> }) {
  const me = await currentMe();
  if (!canReadLoans(me.roles)) return <NoAccess area="Loans" />;
  const q = await searchParams;
  return (
    <LoansView
      initial={{
        tab: isOneOf(LOANS_TABS, q.tab) ? q.tab : "all",
        status: isOneOf(LOAN_FILTERS, q.status) ? q.status : "all",
        kind: isOneOf(PAYMENT_KINDS, q.kind) ? q.kind : "",
      }}
    />
  );
}
