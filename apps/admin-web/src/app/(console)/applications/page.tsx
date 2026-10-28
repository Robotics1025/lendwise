import type { Metadata } from "next";

import { ApplicationQueue, QUEUE_VIEWS, type QueueView } from "@/components/queue/ApplicationQueue";
import { NoAccess, PageHeader } from "@/components/StateViews";
import { can } from "@/lib/roles";
import { currentMe } from "@/lib/server/page";

export const metadata: Metadata = { title: "Applications" };

export default async function ApplicationsPage({ searchParams }: { searchParams: Promise<{ view?: string }> }) {
  const me = await currentMe();
  if (!can(me.roles, "applications")) return <NoAccess area="Applications" />;
  const raw = (await searchParams).view;
  const view = QUEUE_VIEWS.includes(raw as QueueView) ? (raw as QueueView) : "open";
  return (
    <>
      <PageHeader title="Applications" lead="Loan applications by SLA. Open one to review the applicant and record a decision." />
      <ApplicationQueue view={view} />
    </>
  );
}
