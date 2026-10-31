import type { Metadata } from "next";

import { VerifyEmail } from "@/components/auth/VerifyEmail";

import { AuthAside } from "../AuthAside";
import { AuthColumn } from "../AuthColumn";

export const metadata: Metadata = { title: "Confirm your email" };

type SearchParams = Promise<{ token?: string | string[] }>;

export default async function VerifyEmailPage({ searchParams }: { searchParams: SearchParams }) {
  const raw = (await searchParams).token;
  const token = typeof raw === "string" && /^[A-Za-z0-9_-]{16,256}$/.test(raw) ? raw : null;
  return (
    <>
      <AuthColumn>
        <VerifyEmail token={token} />
      </AuthColumn>
      <AuthAside title="Almost there." body="Confirm your email to finish creating your account, then apply in minutes." />
    </>
  );
}
