import type { Metadata } from "next";

import { Profile } from "@/components/settings/AccountPages";

export const metadata: Metadata = { title: "My profile" };

export default function Page() {
  return <Profile />;
}
