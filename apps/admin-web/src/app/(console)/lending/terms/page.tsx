import type { Metadata } from "next";

import { Terms } from "@/components/lending/Terms";

export const metadata: Metadata = { title: "Loan terms" };

export default function TermsPage() {
  return <Terms />;
}
