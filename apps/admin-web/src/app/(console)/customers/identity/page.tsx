import type { Metadata } from "next";

import { Identity } from "@/components/customers/Identity";

export const metadata: Metadata = { title: "Identity verification" };

export default function IdentityPage() {
  return <Identity />;
}
