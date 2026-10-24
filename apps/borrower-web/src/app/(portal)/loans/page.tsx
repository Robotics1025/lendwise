import type { Metadata } from "next";
import { EmptyLoanState } from "@/components/home/EmptyLoanState";

export const metadata: Metadata = { title: "Loans" };

export default function LoansPage() {
  return (
    <div className="space-y-6">
      <h1 className="page-title">Loans</h1>
      <EmptyLoanState title="No active loan yet" icon="wallet" />
    </div>
  );
}
