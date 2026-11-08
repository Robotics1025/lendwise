import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { PhoneForm } from "@/components/auth/PhoneForm";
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
          Enter your phone number
        </h1>
        <p className="mt-3 mb-8 text-center text-[14px] text-[var(--af-muted)]">
          We will send you a code by SMS to sign in or create your account.
        </p>
        <PhoneForm next={next} />
      </AuthColumn>
      <AuthAside
        title="Borrow with confidence."
        body="Apply for a loan, track your repayments, and manage your borrowing—all in one place."
      />
    </>
  );
}
