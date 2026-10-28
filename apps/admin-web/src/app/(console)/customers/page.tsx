import type { Metadata } from "next";

import { ComingSoon } from "@/components/shell/ComingSoon";
import { comingSoon } from "@/lib/nav";

export const metadata: Metadata = { title: "Customers" };

export default function Page() {
  return <ComingSoon item={comingSoon("/customers")} />;
}
