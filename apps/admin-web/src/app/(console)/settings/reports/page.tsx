import type { Metadata } from "next";

import { NoAccess } from "@/components/app/NoAccess";
import { Reports } from "@/components/reports/Reports";
import { canReadPortfolio } from "@/lib/portfolio";
import { currentMe } from "@/lib/server/page";

export const metadata: Metadata = { title: "Reports" };

export default async function ReportsPage() {
  const me = await currentMe();
  if (!canReadPortfolio(me.roles)) return <NoAccess area="Reports" />;
  return <Reports />;
}
