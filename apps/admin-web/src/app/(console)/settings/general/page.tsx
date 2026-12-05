import type { Metadata } from "next";

import { General } from "@/components/settings/AccountPages";

export const metadata: Metadata = { title: "General" };

export default function Page() {
  return <General />;
}
