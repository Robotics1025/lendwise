import type { Metadata } from "next";

import { Support } from "@/components/support/Support";

export const metadata: Metadata = { title: "Support" };

export default async function SupportPage({ searchParams }: { searchParams: Promise<{ ticket?: string }> }) {
  const t = (await searchParams).ticket;
  return <Support initial={typeof t === "string" ? t : undefined} />;
}
