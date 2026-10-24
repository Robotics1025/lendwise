import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { SigninForm } from "@/components/auth/SigninForm";
import { BRAND } from "@/content/brand";
import { safeNext } from "@/lib/auth/validation";
import { getAccount } from "@/lib/server/session";

import { AuthAside } from "../AuthAside";

export const metadata: Metadata = { title: "Log in" };
export const dynamic = "force-dynamic";

type SearchParams = Promise<{ next?: string | string[] }>;

export default async function SigninPage({ searchParams }: { searchParams: SearchParams }) {
  const raw = (await searchParams).next;
  const next = safeNext(typeof raw === "string" ? raw : null);
  if ((await getAccount()).status === "signed-in") redirect(next);
  return (
    <>
      <section aria-labelledby="signin-title" className="mx-auto w-full max-w-[420px] lg:mx-0 lg:justify-self-end">
        <h1 id="signin-title" className="mb-6 text-3xl font-bold tracking-tight sm:text-4xl">
          Log in to {BRAND.name}
        </h1>
        <SigninForm next={next} />
        <p className="mt-8 text-center text-sm">
          New here?{" "}
          <Link href="/signup" className="link">
            Create an account
          </Link>
        </p>
      </section>
      <AuthAside note="Every shilling shown first" />
    </>
  );
}
