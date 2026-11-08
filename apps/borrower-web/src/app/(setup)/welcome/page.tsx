import type { Metadata } from "next";

import { WelcomeFlow } from "@/components/onboarding/WelcomeFlow";

export const metadata: Metadata = { title: "Welcome" };

export default function WelcomePage() {
  return <WelcomeFlow />;
}
