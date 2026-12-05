import type { Metadata } from "next";

import { AllCustomers } from "@/components/customers/AllCustomers";

export const metadata: Metadata = { title: "All customers" };

export default async function CustomersPage({ searchParams }: { searchParams: Promise<{ query?: string }> }) {
  const q = (await searchParams).query;
  return <AllCustomers query={typeof q === "string" ? q.slice(0, 100) : ""} />;
}
