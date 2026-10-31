import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { SetPasswordForm } from "@/components/auth/SetPasswordForm";
import { getAccount } from "@/lib/server/session";

import { SignupStep } from "../SignupStep";

export const metadata: Metadata = { title: "Secure your account" };
export const dynamic = "force-dynamic";

/** Sign-up step 3: a password for the account the code just signed in. */
export default async function SetPasswordPage() {
  const account = await getAccount();
  if (account.status === "anonymous") redirect("/signup");
  if (account.status === "signed-in" && account.me.onboarding_completed) redirect("/");
  return (
    <SignupStep title="Secure your account">
      <SetPasswordForm />
    </SignupStep>
  );
}
