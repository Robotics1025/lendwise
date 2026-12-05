import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { AuthShell } from "@/components/auth/AuthShell";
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
    <AuthShell
      title="Welcome back"
      description="Sign in with the work email your admin invited. This console is for LendWise staff, not borrowers."
      footer={<p>New to the team? Open the invite link in your email to choose a password. Forgotten it? Ask a LendWise admin for a new invite.</p>}
    >
      <SigninForm next={next} />
    </AuthShell>
  );
}
