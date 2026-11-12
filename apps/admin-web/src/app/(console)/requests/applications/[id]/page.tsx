import type { Metadata } from "next";

import { ApplicationDetail } from "@/components/requests/ApplicationDetail";
import { NoAccessState } from "@/components/requests/NoAccessState";
import { can } from "@/lib/roles";
import { currentMe } from "@/lib/server/page";

export const metadata: Metadata = { title: "Loan application" };

export default async function ApplicationPage({ params }: { params: Promise<{ id: string }> }) {
  const [{ id }, me] = await Promise.all([params, currentMe()]);
  if (!can(me.roles, "applications")) return <NoAccessState area="Loan applications" />;
  return <ApplicationDetail applicationId={id} />;
}
