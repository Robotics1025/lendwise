import type { Metadata } from "next";
import Link from "next/link";

import { Icon } from "@/components/Icon";
import { IdentityVerification } from "@/components/identity/IdentityVerification";

export const metadata: Metadata = { title: "Verify your identity" };

export default async function VerifyIdentityPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { next } = await searchParams;
  const fromApply = next === "apply";
  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <p>
        <Link href="/" className="link inline-flex min-h-11 items-center gap-1 text-sm">
          <Icon name="arrow-left" size={18} />
          Home
        </Link>
      </p>
      {fromApply ? (
        <p className="notice-info flex items-start gap-2" role="status">
          <Icon name="info" size={18} className="mt-0.5 shrink-0 text-info" />
          Before you apply, we need to confirm who you are. Send your ID details below, then continue to your
          application.
        </p>
      ) : null}
      <div className="card">
        <IdentityVerification variant="page" next={fromApply ? "apply" : null} />
      </div>
    </div>
  );
}
