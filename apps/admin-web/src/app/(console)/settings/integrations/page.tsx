import type { Metadata } from "next";

import { Integrations } from "@/components/settings/AccountPages";

export const metadata: Metadata = { title: "Integrations" };

export default function Page() {
  return <Integrations />;
}
