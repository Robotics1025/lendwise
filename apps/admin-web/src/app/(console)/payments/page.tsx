import type { Metadata } from "next";

import { PaymentList } from "@/components/payments/PaymentList";
import { NoAccess } from "@/components/StateViews";
import { canReadLoans } from "@/lib/servicing";
import { currentMe } from "@/lib/server/page";

export const metadata: Metadata = { title: "Payments" };

export default async function PaymentsPage() {
  const me = await currentMe();
  if (!canReadLoans(me.roles)) return <NoAccess area="Payments" />;
  return <PaymentList />;
}
