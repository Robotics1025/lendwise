import type { Metadata } from "next";

import { ApplicationQueue } from "@/components/queue/ApplicationQueue";
import { NoAccess, PageHeader } from "@/components/StateViews";
import { can } from "@/lib/roles";
import { currentMe } from "@/lib/server/page";
import { QUEUE_VIEWS, isOneOf } from "@/lib/views";

export const metadata: Metadata = { title: "Applications" };

export default async function ApplicationsPage({ searchParams }: { searchParams: Promise<{ view?: string }> }) {
  const me = await currentMe();
  if (!can(me.roles, "applications")) return <NoAccess area="Applications" />;
  const raw = (await searchParams).view;
  const view = isOneOf(QUEUE_VIEWS, raw) ? raw : "open";
  return (
    <>
      <PageHeader title="Applications" lead="Loan applications by SLA. Open one to review the applicant and record a decision." />
      <ApplicationQueue view={view} />
    </>
  );
}
