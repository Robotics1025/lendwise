import type { Metadata } from "next";

import { PaymentList } from "@/components/payments/PaymentList";
import { NoAccess } from "@/components/StateViews";
import { canReadLoans } from "@/lib/servicing";
import { currentMe } from "@/lib/server/page";
import { isOneOf } from "@/lib/views";

export const metadata: Metadata = { title: "Payments" };

const KINDS = ["payout", "repayment"] as const;

export default async function PaymentsPage({ searchParams }: { searchParams: Promise<{ kind?: string }> }) {
  const me = await currentMe();
  if (!canReadLoans(me.roles)) return <NoAccess area="Payments" />;
  const raw = (await searchParams).kind;
  const kind = isOneOf(KINDS, raw) ? raw : "";
  return <PaymentList key={kind} initialKind={kind} />;
}
