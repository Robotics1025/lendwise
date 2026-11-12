import type { Metadata } from "next";

import { NoAccess } from "@/components/app/NoAccess";
import { StaffManager } from "@/components/staff/StaffManager";
import { can } from "@/lib/roles";
import { currentMe } from "@/lib/server/page";

export const metadata: Metadata = { title: "Staff" };

export default async function StaffPage() {
  const me = await currentMe();
  if (!can(me.roles, "staff")) return <NoAccess area="Staff" />;
  return <StaffManager />;
}
