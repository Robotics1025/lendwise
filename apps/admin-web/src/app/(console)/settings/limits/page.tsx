import type { Metadata } from "next";

import { NoAccess } from "@/components/app/NoAccess";
import { LimitPolicies } from "@/components/limits/LimitPolicies";
import { can } from "@/lib/roles";
import { currentMe } from "@/lib/server/page";

export const metadata: Metadata = { title: "Borrowing limits" };

export default async function LimitsPage() {
  const me = await currentMe();
  if (!can(me.roles, "limitPolicies")) return <NoAccess area="Borrowing limits" />;
  return <LimitPolicies />;
}
