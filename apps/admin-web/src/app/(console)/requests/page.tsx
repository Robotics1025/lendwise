import type { Metadata } from "next";

import { NoAccessState } from "@/components/requests/NoAccessState";
import { RequestsView } from "@/components/requests/RequestsView";
import { can } from "@/lib/roles";
import { currentMe } from "@/lib/server/page";
import { IDENTITY_TAB_IDS, isOneOf, QUEUE_VIEWS } from "@/lib/views";

export const metadata: Metadata = { title: "Requests" };

export default async function RequestsPage({ searchParams }: { searchParams: Promise<{ tab?: string; view?: string; status?: string }> }) {
  const me = await currentMe();
  const apps = can(me.roles, "applications");
  const ids = can(me.roles, "identityReviews");
  if (!apps && !ids) return <NoAccessState area="Requests" />;
  const query = await searchParams;
  const tab = (query.tab === "id-checks" && ids) || !apps ? "id-checks" : "applications";
  return (
    <RequestsView
      tab={tab}
      view={isOneOf(QUEUE_VIEWS, query.view) ? query.view : "open"}
      idStatus={isOneOf(IDENTITY_TAB_IDS, query.status) ? query.status : "pending"}
    />
  );
}
