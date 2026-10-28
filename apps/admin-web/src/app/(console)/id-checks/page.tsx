import type { Metadata } from "next";

import { IdentityQueue } from "@/components/identity/IdentityQueue";
import { NoAccess, PageHeader } from "@/components/StateViews";
import { can } from "@/lib/roles";
import { currentMe } from "@/lib/server/page";
import { IDENTITY_TAB_IDS, isOneOf } from "@/lib/views";

export const metadata: Metadata = { title: "ID checks" };

export default async function IdChecksPage({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  const me = await currentMe();
  if (!can(me.roles, "identityReviews")) return <NoAccess area="ID checks" />;
  const raw = (await searchParams).status;
  const tab = isOneOf(IDENTITY_TAB_IDS, raw) ? raw : "pending";
  return (
    <>
      <PageHeader title="ID checks" lead="Borrowers' National ID submissions, oldest first. Verify before any application can be approved." />
      <IdentityQueue tab={tab} />
    </>
  );
}
