import Link from "next/link";

import { AuthTabs } from "@/components/auth/AuthTabs";

import { AuthAside } from "../AuthAside";
import { AuthColumn } from "../AuthColumn";

/**
 * The three password-recovery screens share one frame in the design ("Lenwise · Forgot Password",
 * "Verify Recovery Code", "Reset Password"): heading, tabs on Sign In, the step, "Back to Sign In",
 * "Don't have an account?" and the illustration panel.
 */
export function RecoveryStep({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <>
      <AuthColumn labelledBy="recovery-title">
        <h1 id="recovery-title" className="text-center text-[30px] font-medium text-[var(--af-heading)] sm:-mx-[40px]">
          {title}
        </h1>
        <div className="mt-[35px]">
          <AuthTabs active="signin" />
        </div>
        <div className="mt-[66px]">{children}</div>
        <Link href="/signin" className="af-back-link mt-[38px] inline-block">
          Back to Sign In
        </Link>
        <p className="mt-[85px] flex flex-wrap items-center justify-center gap-x-[19px] text-[14px]">
          <span className="text-[var(--af-muted)]">Don&apos;t have an account?</span>
          <Link href="/signup" className="font-medium text-[var(--af-heading)] hover:underline dark:text-[var(--af-link)]">
            Sign Up here
          </Link>
        </p>
      </AuthColumn>
      <AuthAside
        title="Borrow with confidence."
        body="Apply for a loan, track your repayments, and manage your borrowing—all in one place."
      />
    </>
  );
}
