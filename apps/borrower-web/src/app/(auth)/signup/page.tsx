import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { AuthTabs } from "@/components/auth/AuthTabs";
import { SignupForm } from "@/components/auth/SignupForm";
import { getAccount } from "@/lib/server/session";

import { AuthAside } from "../AuthAside";
import { AuthColumn } from "../AuthColumn";

export const metadata: Metadata = { title: "Create account" };
export const dynamic = "force-dynamic";

export default async function SignupPage() {
  if ((await getAccount()).status === "signed-in") redirect("/");
  return (
    <>
      <AuthColumn labelledBy="signup-title">
        <h1 id="signup-title" className="text-center text-[30px] font-medium text-[var(--af-heading)]">
          Create account
        </h1>
        <div className="mt-[35px] mb-[13px]">
          <AuthTabs active="signup" />
        </div>
        <SignupForm />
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
