import type { Metadata } from "next";

import { DashboardView } from "@/components/home/DashboardView";
import { firstName } from "@/lib/mobile-money";
import { getAccount } from "@/lib/server/session";

export const metadata: Metadata = { title: "Overview" };

export default async function HomePage() {
  // The portal layout has already redirected anyone who is not signed in.
  const account = await getAccount();
  const me = account.status === "signed-in" ? account.me : null;
  return <DashboardView firstName={firstName(me?.display_name ?? null)} identityStatus={me?.identity_status ?? null} />;
}
