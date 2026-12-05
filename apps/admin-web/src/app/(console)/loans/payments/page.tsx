import type { Metadata } from "next";

import { Payments } from "@/components/loans/Payments";

export const metadata: Metadata = { title: "Payments" };

export default function PaymentsPage() {
  return <Payments />;
}
