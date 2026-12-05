import type { Metadata } from "next";

import { Applications } from "@/components/applications/Applications";

export const metadata: Metadata = { title: "Loan applications" };

export default async function ApplicationsPage({ searchParams }: { searchParams: Promise<{ open?: string; delayed?: string }> }) {
  const q = await searchParams;
  return <Applications openId={typeof q.open === "string" ? q.open : undefined} delayed={q.delayed === "1"} />;
}
