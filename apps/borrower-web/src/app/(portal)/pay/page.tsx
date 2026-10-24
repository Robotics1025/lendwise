import type { Metadata } from "next";
import { EmptyLoanState } from "@/components/home/EmptyLoanState";

export const metadata: Metadata = { title: "Pay" };

export default function PayPage() {
  return (
    <div className="space-y-6">
      <h1 className="page-title">Pay</h1>
      <EmptyLoanState title="Nothing to pay yet" icon="smartphone" />
    </div>
  );
}
