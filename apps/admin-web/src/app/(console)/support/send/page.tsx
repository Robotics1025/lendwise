import type { Metadata } from "next";

import { SendMessage } from "@/components/support/SendMessage";

export const metadata: Metadata = { title: "Send message" };

export default async function SendMessagePage({ searchParams }: { searchParams: Promise<{ customer?: string }> }) {
  const c = (await searchParams).customer;
  return <SendMessage initial={typeof c === "string" ? c : undefined} />;
}
