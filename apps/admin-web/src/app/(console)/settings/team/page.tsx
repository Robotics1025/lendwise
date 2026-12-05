import type { Metadata } from "next";

import { Team } from "@/components/settings/Team";

export const metadata: Metadata = { title: "Team management" };

export default function Page() {
  return <Team />;
}
