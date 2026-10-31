import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { ApplyWizard } from "@/components/apply/ApplyWizard";
import { canApply } from "@/lib/identity";
import { getAccount } from "@/lib/server/session";

export const metadata: Metadata = { title: "Apply for a loan" };

export default async function ApplyPage() {
  const account = await getAccount();
  // Applying needs identity submitted at least (contract: 403 identity_not_submitted otherwise).
  if (account.status === "signed-in" && !canApply(account.me.identity_status)) redirect("/verify-identity?next=apply");
  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <h1 className="page-title">Apply for a loan</h1>
        <p className="mt-2 text-text-muted">Three short steps. You see every cost before you send anything.</p>
      </div>
      <div className="card">
        <ApplyWizard />
      </div>
    </div>
  );
}
