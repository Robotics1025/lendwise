import Link from "next/link";

import type { IdentityStatus } from "@/lib/api-types";

import { Icon, type IconName } from "../Icon";

interface BannerCopy {
  icon: IconName;
  title: string;
  body: string;
  cta: string | null;
  tone: string;
}

const COPY: Record<Exclude<IdentityStatus, "verified">, BannerCopy> = {
  not_started: {
    icon: "id-card",
    title: "Verify your identity to apply",
    body: "Have your National ID ready. It takes about 3 minutes.",
    cta: "Verify now",
    tone: "bg-mint-wash text-brand-green-text",
  },
  in_progress: {
    icon: "id-card",
    title: "Finish verifying your identity",
    body: "You've started. Add what's missing and send it for checking to apply.",
    cta: "Continue",
    tone: "bg-mint-wash text-brand-green-text",
  },
  pending: {
    icon: "clock",
    title: "We're checking your ID",
    body: "This usually takes up to 1 working day. You can still apply in the meantime.",
    cta: null,
    tone: "bg-info-wash text-info",
  },
  rejected: {
    icon: "circle-alert",
    title: "We couldn't verify your ID",
    body: "See what to fix and send it again.",
    cta: "Fix and resubmit",
    tone: "bg-danger-wash text-danger",
  },
};

/**
 * Dashboard and Profile reminder while identity is not verified: a call to action until it is
 * submitted (or after a rejection), a calm status while it is being checked, nothing once verified.
 */
export function IdentityBanner({ status, headingLevel = 2 }: { status: IdentityStatus | null | undefined; headingLevel?: 2 | 3 }) {
  if (!status || status === "verified") return null;
  const copy = COPY[status];
  const Heading = `h${headingLevel}` as const;
  return (
    <section
      aria-labelledby="identity-banner-title"
      data-testid="identity-banner"
      data-status={status}
      className="card flex flex-col gap-4 sm:flex-row sm:items-center"
    >
      <span className={`flex size-12 shrink-0 items-center justify-center rounded-full ${copy.tone}`}>
        <Icon name={copy.icon} size={24} />
      </span>
      <div className="min-w-0 flex-1">
        <Heading id="identity-banner-title" className="text-lg font-semibold">
          {copy.title}
        </Heading>
        <p className="text-sm text-text-muted">{copy.body}</p>
      </div>
      {copy.cta ? (
        <Link href="/verify-identity" className="btn-primary shrink-0">
          {copy.cta}
          <Icon name="arrow-right" size={20} />
        </Link>
      ) : null}
    </section>
  );
}
