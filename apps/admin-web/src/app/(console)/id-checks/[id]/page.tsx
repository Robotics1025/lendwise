import type { Metadata } from "next";

import { IdentityReviewView } from "@/components/identity/IdentityReviewView";
import { NoAccess } from "@/components/StateViews";
import { can } from "@/lib/roles";
import { currentMe } from "@/lib/server/page";

export const metadata: Metadata = { title: "ID check" };

export default async function IdCheckPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const me = await currentMe();
  if (!can(me.roles, "identityReviews")) return <NoAccess area="ID checks" />;
  return <IdentityReviewView accountId={id} />;
}
