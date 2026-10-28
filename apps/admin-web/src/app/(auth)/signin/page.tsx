import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { AuthCard } from "@/components/auth/AuthCard";
import { SigninForm } from "@/components/auth/SigninForm";
import { getAccount } from "@/lib/server/session";
import { safeNext } from "@/lib/validation";

export const metadata: Metadata = { title: "LendWise staff sign-in" };
export const dynamic = "force-dynamic";

type SearchParams = Promise<{ next?: string | string[] }>;

export default async function SigninPage({ searchParams }: { searchParams: SearchParams }) {
  const raw = (await searchParams).next;
  const next = safeNext(typeof raw === "string" ? raw : null);
  if ((await getAccount()).status === "signed-in") redirect(next);
  return (
    <AuthCard
      heading="Staff sign-in"
      footer={<p className="text-text-muted">New to the team? Open the invite link in your email to choose a password. Forgotten it? Ask a LendWise admin for a new invite.</p>}
    >
      <p className="mb-5 text-center text-sm text-text-muted">Use the work email your admin invited. This portal is not for borrowers.</p>
      <SigninForm next={next} />
    </AuthCard>
  );
}
