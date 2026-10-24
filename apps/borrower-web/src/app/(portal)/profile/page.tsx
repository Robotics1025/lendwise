import type { Metadata } from "next";
import Link from "next/link";
import { StatusChip } from "@zenka/ui";
import { Icon } from "@/components/Icon";
import { SignOutButton } from "@/components/SignOutButton";
import { formatUgMobile, mobileMoneyProvider } from "@/lib/mobile-money";
import { getAccount } from "@/lib/server/session";

export const metadata: Metadata = { title: "Profile" };

export default async function ProfilePage() {
  // The portal layout has already redirected anyone who is not signed in.
  const account = await getAccount();
  if (account.status !== "signed-in") return null;
  const { me } = account;
  return (
    <div className="max-w-2xl space-y-6">
      <h1 className="page-title">Profile</h1>

      <section aria-labelledby="details-heading" className="card">
        <h2 id="details-heading" className="text-lg font-semibold">
          Your details
        </h2>
        <dl className="mt-3 divide-y divide-line">
          <Row label="Full name">{me.display_name ?? "Not added yet"}</Row>
          <Row label="Email">
            <span className="flex flex-wrap items-center gap-2">
              {me.email ?? "Not added"}
              {me.email ? (
                <StatusChip
                  tone={me.email_verified ? "success" : "warning"}
                  label={me.email_verified ? "Confirmed" : "Not confirmed"}
                />
              ) : null}
            </span>
          </Row>
        </dl>
      </section>

      <section id="mobile-money" aria-labelledby="momo-heading" className="card scroll-mt-24">
        <h2 id="momo-heading" className="text-lg font-semibold">
          Mobile money
        </h2>
        {me.mobile_money_number ? (
          <dl className="mt-3 divide-y divide-line">
            <Row label="Number">
              <span className="tabular-nums">{formatUgMobile(me.mobile_money_number)}</span>
            </Row>
            <Row label="Network">{mobileMoneyProvider(me.mobile_money_number)}</Row>
          </dl>
        ) : (
          <p className="mt-2 text-text-muted">No number added yet.</p>
        )}
        <p className="mt-4 flex items-start gap-2 text-sm text-text-muted">
          <Icon name="info" size={18} className="mt-0.5 shrink-0" />
          <span>
            Your loan is sent only to a number registered in your name. To change it, please{" "}
            <Link href="/help" className="link">
              contact support
            </Link>{" "}
            so we can confirm it is you.
          </span>
        </p>
      </section>

      <div className="max-w-xs">
        <SignOutButton />
      </div>
    </div>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid gap-1 py-3 sm:grid-cols-[10rem_1fr]">
      <dt className="text-sm text-text-muted">{label}</dt>
      <dd className="font-medium">{children}</dd>
    </div>
  );
}
