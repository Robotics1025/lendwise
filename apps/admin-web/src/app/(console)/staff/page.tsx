import type { Metadata } from "next";

import { StaffManager } from "@/components/staff/StaffManager";
import { NoAccess } from "@/components/StateViews";
import { can } from "@/lib/roles";
import { currentMe } from "@/lib/server/page";

export const metadata: Metadata = { title: "Staff" };

export default async function StaffPage() {
  const me = await currentMe();
  if (!can(me.roles, "staff")) return <NoAccess area="Staff" />;
  return <StaffManager />;
}
