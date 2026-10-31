import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { AuthTabs } from "@/components/auth/AuthTabs";
import { SigninForm } from "@/components/auth/SigninForm";
import { safeNext } from "@/lib/auth/validation";
import { getAccount } from "@/lib/server/session";

import { AuthAside } from "../AuthAside";
import { AuthColumn } from "../AuthColumn";

export const metadata: Metadata = { title: "Log in" };
export const dynamic = "force-dynamic";

type SearchParams = Promise<{ next?: string | string[] }>;

export default async function SigninPage({ searchParams }: { searchParams: SearchParams }) {
  const raw = (await searchParams).next;
  const next = safeNext(typeof raw === "string" ? raw : null);
  if ((await getAccount()).status === "signed-in") redirect(next);
  return (
    <>
      <AuthColumn labelledBy="signin-title">
        <h1 id="signin-title" className="text-center text-[30px] font-medium text-[var(--af-heading)]">
          Welcome back
        </h1>
        <div className="mt-[26px] mb-[27px]">
          <AuthTabs active="signin" />
        </div>
        <SigninForm next={next} />
        <p className="mt-[41px] flex flex-wrap items-center justify-center gap-x-[19px] text-[14px]">
          <span className="text-[var(--af-muted)]">Don&rsquo;t have an account?</span>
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
