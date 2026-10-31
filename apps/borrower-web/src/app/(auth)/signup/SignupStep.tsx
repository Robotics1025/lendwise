import Link from "next/link";

import { AuthTabs } from "@/components/auth/AuthTabs";

import { AuthAside } from "../AuthAside";
import { AuthColumn } from "../AuthColumn";

/**
 * The three sign-up screens share one frame in the design: heading, Sign In / Sign Up tabs, the
 * step's content, "Already have an account?" and the illustration panel.
 */
export function SignupStep({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <>
      <AuthColumn labelledBy="signup-title">
        <h1 id="signup-title" className="text-center text-[30px] font-medium text-[var(--af-heading)]">
          {title}
        </h1>
        <div className="mt-[35px]">
          <AuthTabs active="signup" />
        </div>
        <div className="mt-[81px]">{children}</div>
        <p className="mt-[20px] flex flex-wrap items-center justify-center gap-x-[19px] text-[14px]">
          <span className="text-[var(--af-muted)]">Already have an account?</span>
          <Link href="/signin" className="font-medium text-[var(--af-heading)] hover:underline dark:text-[var(--af-link)]">
            Sign In here
          </Link>
        </p>
      </AuthColumn>
      <AuthAside
        title="Start your borrowing journey."
        body="Create your account to apply for loans, track decisions, and manage repayments."
      />
    </>
  );
}
