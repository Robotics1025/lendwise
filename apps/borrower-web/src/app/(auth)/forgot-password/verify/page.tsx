import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { ResetCodeForm } from "@/components/auth/ResetCodeForm";
import { emailError, normaliseEmail } from "@/lib/auth/validation";

import { RecoveryStep } from "../RecoveryStep";

export const metadata: Metadata = { title: "Check your email" };

type SearchParams = Promise<{ email?: string | string[] }>;

/** Recovery step 2: the 6-digit code from the email. */
export default async function ResetCodePage({ searchParams }: { searchParams: SearchParams }) {
  const raw = (await searchParams).email;
  if (typeof raw !== "string" || emailError(raw)) redirect("/forgot-password");
  return (
    <RecoveryStep title="Check your email">
      <ResetCodeForm email={normaliseEmail(raw)} />
    </RecoveryStep>
  );
}
