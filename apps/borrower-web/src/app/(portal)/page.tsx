import type { Metadata } from "next";
import Link from "next/link";

import { DashboardView } from "@/components/home/DashboardView";
import { firstName } from "@/lib/mobile-money";
import { getAccount } from "@/lib/server/session";

export const metadata: Metadata = { title: "Overview" };

export default async function HomePage() {
  // The portal layout has already redirected anyone who is not signed in.
  const account = await getAccount();
  const me = account.status === "signed-in" ? account.me : null;
  return (
    <>
      {me && !me.onboarding_completed ? (
        <section className="mb-6 rounded-card bg-surface-raised p-6">
          <h2 className="text-2xl font-bold">Borrow money fast!</h2>
          <p className="mt-1 text-text-muted">Complete your account setup to apply for a loan.</p>
          <Link href="/onboarding" className="af-primary mt-4 inline-flex w-auto px-8">
            Start now
          </Link>
        </section>
      ) : null}
      <DashboardView firstName={firstName(me?.display_name ?? null)} identityStatus={me?.identity_status ?? null} />
    </>
  );
}
