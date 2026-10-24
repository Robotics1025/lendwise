import type { Metadata } from "next";

import { OnboardingFlow } from "@/components/onboarding/OnboardingFlow";
import { getAccount } from "@/lib/server/session";

export const metadata: Metadata = { title: "Set up your account" };

export default async function OnboardingPage() {
  const account = await getAccount();
  const me = account.status === "signed-in" ? account.me : null;
  return <OnboardingFlow initialName={me?.display_name ?? ""} email={me?.email ?? null} />;
}
