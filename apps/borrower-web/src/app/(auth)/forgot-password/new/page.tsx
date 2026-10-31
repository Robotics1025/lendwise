import type { Metadata } from "next";

import { ResetPasswordForm } from "@/components/auth/ResetPasswordForm";

import { RecoveryStep } from "../RecoveryStep";

export const metadata: Metadata = { title: "Choose a new password" };

/** Recovery step 3: the new password (the reset token is held in this tab only). */
export default function NewPasswordPage() {
  return (
    <RecoveryStep title="Choose a new password">
      <ResetPasswordForm />
    </RecoveryStep>
  );
}
