import type { ApplicationStatus, IdentityStatus, LoanStatus, PaymentStatus, SupportTicketStatus } from "@lendwise/api-types";

import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

/** The colour family of a status. Colour is never the only signal: the label always says it. */
export type StatusTone = "success" | "warning" | "danger" | "info" | "neutral";

export type StatusKind = "application" | "identity" | "loan" | "payment" | "ticket";

interface StatusStyle {
  label: string;
  tone: StatusTone;
}

/**
 * Plain-language labels for every status the console shows (docs/design/admin-redesign-plan.md,
 * "Plain language"). Keep the backend value out of the UI: staff read these words.
 */
export const STATUS_LABELS: {
  application: Record<ApplicationStatus, StatusStyle>;
  identity: Record<IdentityStatus, StatusStyle>;
  loan: Record<LoanStatus, StatusStyle>;
  payment: Record<PaymentStatus, StatusStyle>;
  ticket: Record<SupportTicketStatus, StatusStyle>;
} = {
  application: {
    submitted: { label: "New", tone: "info" },
    in_review: { label: "Being reviewed", tone: "warning" },
    approved: { label: "Approved", tone: "success" },
    offer_accepted: { label: "Offer accepted", tone: "success" },
    rejected: { label: "Turned down", tone: "danger" },
    offer_expired: { label: "Offer expired", tone: "neutral" },
  },
  identity: {
    not_started: { label: "Not started", tone: "neutral" },
    in_progress: { label: "Filling in", tone: "neutral" },
    pending: { label: "To check", tone: "warning" },
    verified: { label: "Verified", tone: "success" },
    rejected: { label: "Rejected", tone: "danger" },
  },
  loan: {
    awaiting_payout: { label: "Money being sent", tone: "info" },
    payout_failed: { label: "Money not sent", tone: "danger" },
    active: { label: "Repaying", tone: "success" },
    repaid: { label: "Paid off", tone: "neutral" },
  },
  payment: {
    held: { label: "On hold", tone: "neutral" },
    pending: { label: "In progress", tone: "info" },
    succeeded: { label: "Done", tone: "success" },
    failed: { label: "Failed", tone: "danger" },
    unknown: { label: "Needs checking", tone: "warning" },
  },
  ticket: {
    open: { label: "Waiting for us", tone: "warning" },
    answered: { label: "Answered", tone: "info" },
    closed: { label: "Closed", tone: "neutral" },
  },
};

const TONE_CLASS: Record<StatusTone, string> = {
  success: "bg-status-success-bg text-status-success ring-status-success/25",
  warning: "bg-status-warning-bg text-status-warning ring-status-warning/25",
  danger: "bg-status-danger-bg text-status-danger ring-status-danger/25",
  info: "bg-status-info-bg text-status-info ring-status-info/25",
  neutral: "bg-status-neutral-bg text-status-neutral ring-status-neutral/25",
};

const DOT_CLASS: Record<StatusTone, string> = {
  success: "bg-status-success",
  warning: "bg-status-warning",
  danger: "bg-status-danger",
  info: "bg-status-info",
  neutral: "bg-status-neutral",
};

/** The label and tone for a status, or the raw value in neutral if the backend sends a new one. */
export function statusStyle(kind: StatusKind, status: string): StatusStyle {
  const table = STATUS_LABELS[kind] as Record<string, StatusStyle>;
  return table[status] ?? { label: status.replaceAll("_", " "), tone: "neutral" };
}

type Props = {
  className?: string;
  /**
   * `pill` (default): a soft tinted pill, for headers and cards. `dot`: a coloured dot and the
   * label in body text, for table rows (docs: lendwise-console-design, "Tables").
   */
  variant?: "pill" | "dot";
  /** A muted line under a `dot` status ("Gold tier", "Paid 3 of 5"). */
  sub?: ReactNode;
} & ({ kind: StatusKind; status: string; tone?: never; label?: never } | { kind?: never; status?: never; tone: StatusTone; label: string });

/**
 * A status: a dot and a plain word, in one of five tones that pass AA contrast in both themes.
 * Use `kind` + `status` for backend statuses, or `tone` + `label` for anything else
 * ("Overdue 5 days"). Tables use `variant="dot"`; the label is always there, so colour is never
 * the only signal.
 */
export function StatusBadge(props: Props) {
  const { label, tone } = props.kind ? statusStyle(props.kind, props.status) : { label: props.label, tone: props.tone };
  if (props.variant === "dot") {
    return (
      <span data-slot="status-badge" data-tone={tone} data-variant="dot" className={cn("inline-grid min-w-0 justify-items-start", props.className)}>
        <span className="inline-flex items-center gap-2 whitespace-nowrap text-sm font-medium text-foreground">
          <span aria-hidden="true" className={cn("size-2 shrink-0 rounded-full", DOT_CLASS[tone])} />
          {label}
        </span>
        {props.sub ? <span className="pl-4 text-xs text-muted-foreground">{props.sub}</span> : null}
      </span>
    );
  }
  return (
    <span
      data-slot="status-badge"
      data-tone={tone}
      className={cn("inline-flex h-6 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border border-current/20 px-2.5 text-[0.7rem] font-semibold uppercase tracking-wide", TONE_CLASS[tone], props.className)}
    >
      <span aria-hidden="true" className={cn("size-1.5 rounded-full", DOT_CLASS[tone])} />
      {label}
    </span>
  );
}
