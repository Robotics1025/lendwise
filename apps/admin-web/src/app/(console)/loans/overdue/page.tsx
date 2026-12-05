import type { Metadata } from "next";

import { OverdueLoans } from "@/components/loans/Loans";

export const metadata: Metadata = { title: "Overdue loans" };

export default function OverduePage() {
  return <OverdueLoans />;
}
