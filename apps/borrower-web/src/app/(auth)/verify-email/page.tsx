import type { Metadata } from "next";

import { VerifyEmail } from "@/components/auth/VerifyEmail";

import { AuthAside } from "../AuthAside";

export const metadata: Metadata = { title: "Confirm your email" };

type SearchParams = Promise<{ token?: string | string[] }>;

export default async function VerifyEmailPage({ searchParams }: { searchParams: SearchParams }) {
  const raw = (await searchParams).token;
  const token = typeof raw === "string" && /^[A-Za-z0-9_-]{16,256}$/.test(raw) ? raw : null;
  return (
    <>
      <section className="mx-auto w-full max-w-[420px] lg:mx-0 lg:justify-self-end">
        <VerifyEmail token={token} />
      </section>
      <AuthAside note="Almost there" />
    </>
  );
}
