import type { Metadata } from "next";

import { ForgotPasswordForm } from "@/components/auth/ForgotPasswordForm";

import { RecoveryStep } from "./RecoveryStep";

export const metadata: Metadata = { title: "Forgot password" };

/** Recovery step 1: the registered email, which gets a 6-digit code. */
export default function ForgotPasswordPage() {
  return (
    <RecoveryStep title="Forgot password?">
      <ForgotPasswordForm />
    </RecoveryStep>
  );
}
