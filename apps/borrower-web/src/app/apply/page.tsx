import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { ApplyForm } from "@/components/ApplyForm";
import { getDevBorrowerId } from "@/lib/server/dev-auth";

export const metadata: Metadata = { title: "Apply for a loan" };

export default async function ApplyPage() {
  const borrowerId = await getDevBorrowerId();
  if (!borrowerId) redirect("/dev-sign-in");
  return (
    <div className="space-y-6">
      <div>
        <h1 className="page-title">Apply for a personal loan</h1>
        <p className="mt-2 text-slate-700">Tell us how much you need and over how long.</p>
      </div>
      <div className="card">
        <ApplyForm borrowerId={borrowerId} />
      </div>
    </div>
  );
}
