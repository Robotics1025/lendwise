import type { Metadata } from "next";

import { PortfolioView } from "@/components/home/Portfolio";
import { NoAccess } from "@/components/StateViews";
import { canReadPortfolio } from "@/lib/portfolio";
import { currentMe } from "@/lib/server/page";

export const metadata: Metadata = { title: "Portfolio" };

export default async function PortfolioPage() {
  const me = await currentMe();
  if (!canReadPortfolio(me.roles)) return <NoAccess area="Portfolio" />;
  return <PortfolioView />;
}
