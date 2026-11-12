import type { Metadata } from "next";

import { IdentityDetail } from "@/components/requests/IdentityDetail";
import { NoAccessState } from "@/components/requests/NoAccessState";
import { can } from "@/lib/roles";
import { currentMe } from "@/lib/server/page";

export const metadata: Metadata = { title: "ID check" };

export default async function IdCheckPage({ params }: { params: Promise<{ id: string }> }) {
  const [{ id }, me] = await Promise.all([params, currentMe()]);
  if (!can(me.roles, "identityReviews")) return <NoAccessState area="ID checks" />;
  return <IdentityDetail accountId={id} />;
}
