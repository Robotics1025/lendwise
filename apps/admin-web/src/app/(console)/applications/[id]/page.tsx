import type { Metadata } from "next";

import { ApplicationReview } from "@/components/review/ApplicationReview";
import { NoAccess } from "@/components/StateViews";
import { can } from "@/lib/roles";
import { currentMe } from "@/lib/server/page";

export const metadata: Metadata = { title: "Application review" };

export default async function ApplicationPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const me = await currentMe();
  if (!can(me.roles, "applications")) return <NoAccess area="Applications" />;
  return <ApplicationReview applicationId={id} />;
}
