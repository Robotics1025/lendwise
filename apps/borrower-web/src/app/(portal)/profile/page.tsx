import type { Metadata } from "next";
import Link from "next/link";
import { StatusChip } from "@lendwise/ui";
import { Icon } from "@/components/Icon";
import { SignOutButton } from "@/components/SignOutButton";
import { IdentityBanner } from "@/components/identity/IdentityBanner";
import type { IdentityStatus } from "@/lib/api-types";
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

      <section id="identity" aria-labelledby="identity-heading" className="card scroll-mt-24">
        <h2 id="identity-heading" className="text-lg font-semibold">
          Identity
        </h2>
        <dl className="mt-3 divide-y divide-line">
          <Row label="National ID">
            <StatusChip tone={IDENTITY_CHIP[me.identity_status].tone} label={IDENTITY_CHIP[me.identity_status].label} />
          </Row>
        </dl>
        {me.identity_status === "verified" ? (
          <p className="mt-2 text-sm text-text-muted">We have confirmed your identity against your National ID.</p>
        ) : (
          <div className="mt-3">
            <IdentityBanner status={me.identity_status} headingLevel={3} />
          </div>
        )}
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

const IDENTITY_CHIP: Record<IdentityStatus, { label: string; tone: "success" | "info" | "warning" | "neutral" }> = {
  not_started: { label: "Not verified yet", tone: "warning" },
  in_progress: { label: "Not sent yet", tone: "warning" },
  pending: { label: "Being checked", tone: "info" },
  verified: { label: "Verified", tone: "success" },
  rejected: { label: "Needs a fix", tone: "warning" },
};
