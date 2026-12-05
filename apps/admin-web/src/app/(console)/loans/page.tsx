import type { Metadata } from "next";

import { AllLoans } from "@/components/loans/Loans";

export const metadata: Metadata = { title: "All loans" };

export default function LoansPage() {
  return <AllLoans />;
}
