import type { Metadata } from "next";

import { CustomerProfile } from "@/components/customers/CustomerProfile";
import { NoAccessState } from "@/components/pages/NoAccessState";
import { canReadCustomers } from "@/lib/servicing";
import { currentMe } from "@/lib/server/page";

export const metadata: Metadata = { title: "Customer" };

export default async function CustomerPage({ params }: { params: Promise<{ id: string }> }) {
  const [{ id }, me] = await Promise.all([params, currentMe()]);
  if (!canReadCustomers(me.roles)) return <NoAccessState area="Customers" />;
  return <CustomerProfile customerId={id} />;
}
