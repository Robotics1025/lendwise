import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { canApply } from "@/lib/identity";
import { getAccount } from "@/lib/server/session";
import { ApplyForm } from "@/components/ApplyForm";

export const metadata: Metadata = { title: "Apply for a loan" };

export default async function ApplyPage() {
  const account = await getAccount();
  // Applying needs identity submitted at least (contract: 403 identity_not_submitted otherwise).
  if (account.status === "signed-in" && !canApply(account.me.identity_status)) redirect("/verify-identity?next=apply");
  return (
    <div className="space-y-6">
      <div>
        <h1 className="page-title">Apply for a personal loan</h1>
        <p className="mt-2 text-text-muted">Tell us how much you need and over how long.</p>
      </div>
      <div className="card">
        <ApplyForm />
      </div>
    </div>
  );
}
