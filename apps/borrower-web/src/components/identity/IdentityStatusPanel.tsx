import type { IdentityStatus } from "@/lib/api-types";

import { Icon, type IconName } from "../Icon";

const COPY: Record<"pending" | "verified" | "rejected", { icon: IconName; title: string; body: string; tone: string }> = {
  pending: {
    icon: "clock",
    title: "We're checking your ID",
    body: "This usually takes up to 1 working day. You can apply for a loan while we check.",
    tone: "bg-info-wash text-info",
  },
  verified: {
    icon: "shield-check",
    title: "Your identity is verified",
    body: "Thank you. You don't need to do anything else.",
    tone: "bg-mint-wash text-brand-green-text",
  },
  rejected: {
    icon: "circle-alert",
    title: "We couldn't verify your ID",
    body: "Please fix the problem below and send it again. It only takes a few minutes.",
    tone: "bg-danger-wash text-danger",
  },
};

/** The outcome after submitting: pending, verified, or rejected with the borrower-facing reason. */
export function IdentityStatusPanel({
  status,
  rejectionReason,
  headingRef,
  children,
}: {
  status: Extract<IdentityStatus, "pending" | "verified" | "rejected">;
  rejectionReason?: string | null;
  headingRef?: React.Ref<HTMLHeadingElement>;
  children?: React.ReactNode;
}) {
  const copy = COPY[status];
  return (
    <div className="flex flex-col items-center gap-4 text-center" data-testid={`identity-${status}`}>
      <span className={`flex size-20 items-center justify-center rounded-full ${copy.tone}`}>
        <Icon name={copy.icon} size={40} />
      </span>
      <h1 ref={headingRef} tabIndex={-1} className="text-3xl font-bold tracking-tight outline-none">
        {copy.title}
      </h1>
      <p className="max-w-md text-text-muted">{copy.body}</p>
      {status === "rejected" && rejectionReason ? (
        <div className="alert-error w-full max-w-md text-left">
          <p className="font-semibold">Reason</p>
          <p className="mt-1">{rejectionReason}</p>
        </div>
      ) : null}
      {children ? <div className="flex w-full flex-col gap-3 sm:w-auto sm:flex-row">{children}</div> : null}
    </div>
  );
}
