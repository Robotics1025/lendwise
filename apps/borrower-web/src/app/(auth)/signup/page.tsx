import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { SignupForm } from "@/components/auth/SignupForm";
import { getAccount } from "@/lib/server/session";

import { SignupStep } from "./SignupStep";

export const metadata: Metadata = { title: "Create account" };
export const dynamic = "force-dynamic";

/** Sign-up step 1: the email address, which gets a one-time code. */
export default async function SignupPage() {
  if ((await getAccount()).status === "signed-in") redirect("/");
  return (
    <SignupStep title="Create your account">
      <SignupForm />
    </SignupStep>
  );
}
