import type { Metadata } from "next";
import Link from "next/link";

import { ResendEmail } from "@/components/auth/ResendEmail";
import { Icon } from "@/components/Icon";
import { emailError, normaliseEmail } from "@/lib/auth/validation";

import { AuthAside } from "../../AuthAside";
import { AuthColumn } from "../../AuthColumn";

export const metadata: Metadata = { title: "Confirm your email" };

type SearchParams = Promise<{ email?: string | string[] }>;

export default async function CheckEmailPage({ searchParams }: { searchParams: SearchParams }) {
  const raw = (await searchParams).email;
  const email = typeof raw === "string" && !emailError(raw) ? normaliseEmail(raw) : null;
  return (
    <>
      <AuthColumn labelledBy="check-title">
        <div className="text-center">
        <span className="mx-auto mb-6 flex size-16 items-center justify-center rounded-full bg-mint-wash text-brand-green-text">
          <Icon name="mail" size={32} />
        </span>
        <h1 id="check-title" className="text-3xl font-bold tracking-tight">
          Confirm your email
        </h1>
        <p className="mt-4 text-text-muted">
          {email ? (
            <>
              We sent a link to <strong className="text-text">{email}</strong>. Open it to finish creating your account.
            </>
          ) : (
            <>We sent you a link. Open it to finish creating your account.</>
          )}
        </p>
        <p className="mt-2 text-sm text-text-muted">The link works for 24 hours. Can&apos;t see it? Check your spam folder.</p>
        <div className="mt-8">{email ? <ResendEmail email={email} /> : null}</div>
        <p className="mt-6 text-sm">
          Wrong email?{" "}
          <Link href="/signup" className="link">
            Start again
          </Link>
        </p>
        </div>
      </AuthColumn>
      <AuthAside title="Almost there." body="Confirm your email to finish creating your account, then apply in minutes." />
    </>
  );
}
