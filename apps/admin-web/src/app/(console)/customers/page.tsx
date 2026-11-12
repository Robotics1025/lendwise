import type { Metadata } from "next";

import { CustomerList } from "@/components/customers/CustomerList";
import { NoAccess } from "@/components/StateViews";
import { canReadCustomers } from "@/lib/servicing";
import { currentMe } from "@/lib/server/page";

export const metadata: Metadata = { title: "Customers" };

export default async function CustomersPage({ searchParams }: { searchParams: Promise<{ query?: string }> }) {
  const me = await currentMe();
  if (!canReadCustomers(me.roles)) return <NoAccess area="Customers" />;
  const raw = (await searchParams).query;
  const query = typeof raw === "string" ? raw.trim().slice(0, 100) : "";
  return <CustomerList key={query} initialQuery={query} />;
}
