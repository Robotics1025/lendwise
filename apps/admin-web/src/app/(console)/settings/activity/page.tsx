import type { Metadata } from "next";

import { Activity } from "@/components/settings/Activity";

export const metadata: Metadata = { title: "Activity history" };

export default function Page() {
  return <Activity />;
}
