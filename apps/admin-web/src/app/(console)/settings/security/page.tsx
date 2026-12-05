import type { Metadata } from "next";

import { Security } from "@/components/settings/AccountPages";

export const metadata: Metadata = { title: "Security" };

export default function Page() {
  return <Security />;
}
