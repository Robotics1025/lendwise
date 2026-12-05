import type { Metadata } from "next";

import { Activation } from "@/components/customers/Activation";

export const metadata: Metadata = { title: "Customer activation" };

export default function ActivationPage() {
  return <Activation />;
}
