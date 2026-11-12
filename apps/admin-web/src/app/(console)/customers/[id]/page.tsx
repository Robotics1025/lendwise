import type { Metadata } from "next";

import { CustomerProfile } from "@/components/customers/CustomerProfile";
import { NoAccess } from "@/components/StateViews";
import { canReadCustomers } from "@/lib/servicing";
import { currentMe } from "@/lib/server/page";

export const metadata: Metadata = { title: "Customer" };

export default async function CustomerPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const me = await currentMe();
  if (!canReadCustomers(me.roles)) return <NoAccess area="Customers" />;
  return <CustomerProfile customerId={id} />;
}
