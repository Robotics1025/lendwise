import type { Metadata } from "next";

import { NoAccess } from "@/components/app/NoAccess";
import { SettingsOverview } from "@/components/settings/SettingsOverview";
import { sectionPagesFor } from "@/lib/nav";
import { currentMe } from "@/lib/server/page";

export const metadata: Metadata = { title: "Settings" };

export default async function SettingsPage() {
  const me = await currentMe();
  if (sectionPagesFor(me.roles, "settings").length === 0) return <NoAccess area="Settings" />;
  return <SettingsOverview />;
}
