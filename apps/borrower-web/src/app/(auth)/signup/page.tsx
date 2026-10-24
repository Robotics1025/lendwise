import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { SignupForm } from "@/components/auth/SignupForm";
import { getAccount } from "@/lib/server/session";

import { AuthAside } from "../AuthAside";

export const metadata: Metadata = { title: "Create your free account" };
export const dynamic = "force-dynamic";

export default async function SignupPage() {
  if ((await getAccount()).status === "signed-in") redirect("/");
  return (
    <>
      <section aria-labelledby="signup-title" className="mx-auto w-full max-w-[420px] lg:mx-0 lg:justify-self-end">
        <h1 id="signup-title" className="mb-6 text-3xl font-bold tracking-tight sm:text-4xl">
          Create your free account
        </h1>
        <SignupForm />
        <p className="mt-8 text-center text-sm">
          Already have an account?{" "}
          <Link href="/signin" className="link">
            Log in
          </Link>
        </p>
      </section>
      <AuthAside note="No hidden fees" />
    </>
  );
}
