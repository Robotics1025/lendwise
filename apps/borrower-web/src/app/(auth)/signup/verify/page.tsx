import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { VerifyCodeForm } from "@/components/auth/VerifyCodeForm";
import { emailError, normaliseEmail } from "@/lib/auth/validation";

import { SignupStep } from "../SignupStep";

export const metadata: Metadata = { title: "Verify your email" };

type SearchParams = Promise<{ email?: string | string[] }>;

/** Sign-up step 2: the 6-digit code sent to the email. */
export default async function VerifyCodePage({ searchParams }: { searchParams: SearchParams }) {
  const raw = (await searchParams).email;
  if (typeof raw !== "string" || emailError(raw)) redirect("/signup");
  return (
    <SignupStep title="Verify your email">
      <VerifyCodeForm email={normaliseEmail(raw)} />
    </SignupStep>
  );
}
