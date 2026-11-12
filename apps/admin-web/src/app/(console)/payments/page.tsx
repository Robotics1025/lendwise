import { redirect } from "next/navigation";

import { loansHref } from "@/lib/loans";
import { PAYMENT_KINDS } from "@/lib/servicing";
import { isOneOf } from "@/lib/views";

/** Payments moved into Loans as a tab; old links keep their kind filter. */
export default async function PaymentsPage({ searchParams }: { searchParams: Promise<{ kind?: string }> }) {
  const { kind } = await searchParams;
  redirect(loansHref({ tab: "payments", kind: isOneOf(PAYMENT_KINDS, kind) ? kind : "" }));
}
