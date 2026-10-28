import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { SigninForm } from "@/components/auth/SigninForm";
import { getAccount } from "@/lib/server/session";
import { safeNext } from "@/lib/validation";

import { AuthAside } from "../AuthAside";

export const metadata: Metadata = { title: "Staff sign-in" };
export const dynamic = "force-dynamic";

type SearchParams = Promise<{ next?: string | string[] }>;

export default async function SigninPage({ searchParams }: { searchParams: SearchParams }) {
  const raw = (await searchParams).next;
  const next = safeNext(typeof raw === "string" ? raw : null);
  if ((await getAccount()).status === "signed-in") redirect(next);
  return (
    <>
      <section aria-labelledby="signin-title" className="mx-auto w-full max-w-[420px] lg:mx-0 lg:justify-self-end">
        <p className="eyebrow mb-2">Staff console</p>
        <h1 id="signin-title" className="mb-2 text-3xl font-bold tracking-tight sm:text-4xl">
          LendWise staff sign-in
        </h1>
        <p className="mb-6 text-text-muted">Use the work email your admin invited. This portal is not for borrowers.</p>
        <SigninForm next={next} />
        <p className="mt-8 text-sm text-text-muted">
          New to the team? Open the invite link in your email to choose a password. Forgotten it? Ask a LendWise admin to send a new invite.
        </p>
      </section>
      <AuthAside />
    </>
  );
}
