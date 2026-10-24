import { redirect } from "next/navigation";

import { ApplyOverlay } from "@/components/apply/ApplyFrame";
import { ApplyWizard } from "@/components/apply/ApplyWizard";
import { canApply } from "@/lib/identity";
import { getAccount } from "@/lib/server/session";

/**
 * /apply opened from inside the portal: the wizard as a dialog over the current page. A direct
 * visit or a refresh renders the full page at app/(portal)/apply instead.
 */
export default async function ApplyModal() {
  const account = await getAccount();
  if (account.status === "signed-in" && !canApply(account.me.identity_status)) redirect("/verify-identity?next=apply");
  return (
    <ApplyOverlay>
      <ApplyWizard />
    </ApplyOverlay>
  );
}
