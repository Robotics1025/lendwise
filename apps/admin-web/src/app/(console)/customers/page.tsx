import type { Metadata } from "next";

import { CustomerList } from "@/components/customers/CustomerList";
import { NoAccess } from "@/components/StateViews";
import { canReadCustomers } from "@/lib/servicing";
import { currentMe } from "@/lib/server/page";

export const metadata: Metadata = { title: "Customers" };

export default async function CustomersPage() {
  const me = await currentMe();
  if (!canReadCustomers(me.roles)) return <NoAccess area="Customers" />;
  return <CustomerList />;
}
