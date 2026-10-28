import type { Metadata } from "next";
import Link from "next/link";

import { SetPasswordForm } from "@/components/auth/SetPasswordForm";
import { Icon } from "@/components/Icon";

import { AuthAside } from "../AuthAside";

export const metadata: Metadata = { title: "Choose your password" };
export const dynamic = "force-dynamic";

/** Invite tokens are URL-safe; anything else is a broken link (the backend still has the final word). */
const TOKEN = /^[A-Za-z0-9_.~-]{16,512}$/;

type SearchParams = Promise<{ token?: string | string[] }>;

export default async function SetPasswordPage({ searchParams }: { searchParams: SearchParams }) {
  const raw = (await searchParams).token;
  const token = typeof raw === "string" && TOKEN.test(raw) ? raw : null;
  return (
    <>
      <section aria-labelledby="set-password-title" className="mx-auto w-full max-w-[420px] lg:mx-0 lg:justify-self-end">
        <p className="eyebrow mb-2">Staff console</p>
        <h1 id="set-password-title" className="mb-2 text-3xl font-bold tracking-tight sm:text-4xl">
          Choose your password
        </h1>
        {token ? (
          <>
            <p className="mb-6 text-text-muted">You were invited to the LendWise staff console. Set a password to finish.</p>
            <SetPasswordForm token={token} />
          </>
        ) : (
          <div role="alert" className="mt-4 flex gap-2 rounded-button bg-danger-wash px-4 py-3 text-sm text-text">
            <Icon name="circle-alert" size={18} className="mt-0.5 shrink-0 text-danger" />
            <span>This link is incomplete. Open the invite link from your email again, or ask a LendWise admin for a new invite.</span>
          </div>
        )}
        <p className="mt-8 text-sm">
          Already set up?{" "}
          <Link href="/signin" className="link">
            Sign in
          </Link>
        </p>
      </section>
      <AuthAside note="Welcome to the team" />
    </>
  );
}
