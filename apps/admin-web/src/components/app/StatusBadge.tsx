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
    submitted: { label: "Pending review", tone: "info" },
    in_review: { label: "Pending review", tone: "info" },
    approved: { label: "Offer sent", tone: "warning" },
    offer_accepted: { label: "Accepted", tone: "success" },
    rejected: { label: "Rejected", tone: "danger" },
    offer_expired: { label: "Offer expired", tone: "neutral" },
  },
  identity: {
    not_started: { label: "Not started", tone: "neutral" },
    in_progress: { label: "Filling in", tone: "neutral" },
    pending: { label: "Pending", tone: "warning" },
    verified: { label: "Verified", tone: "success" },
    rejected: { label: "Rejected", tone: "danger" },
  },
  loan: {
    awaiting_payout: { label: "Awaiting payout", tone: "warning" },
    payout_failed: { label: "Payout failed", tone: "danger" },
    active: { label: "Active", tone: "success" },
    repaid: { label: "Repaid", tone: "neutral" },
  },
  payment: {
    held: { label: "On hold", tone: "neutral" },
    pending: { label: "Pending", tone: "info" },
    succeeded: { label: "Succeeded", tone: "success" },
    failed: { label: "Failed", tone: "danger" },
    unknown: { label: "Checking", tone: "warning" },
  },
  ticket: {
    open: { label: "Open", tone: "info" },
    answered: { label: "Answered", tone: "info" },
    closed: { label: "Resolved", tone: "success" },
  },
};

// Figma "Application / Status" pill colours.
const TONE_CLASS: Record<StatusTone, string> = {
  success: "bg-[#eaf7ef] text-[#16834a] dark:bg-status-success-bg dark:text-status-success",
  warning: "bg-[#fff4d9] text-[#956400] dark:bg-status-warning-bg dark:text-status-warning",
  danger: "bg-[#fdecec] text-[#c62828] dark:bg-status-danger-bg dark:text-status-danger",
  info: "bg-[#efedff] text-[#5954ff] dark:bg-accent dark:text-accent-foreground",
  neutral: "bg-[#f3f4f6] text-[#62626f] dark:bg-status-neutral-bg dark:text-status-neutral",
};

const DOT_CLASS: Record<StatusTone, string> = {
  success: "bg-[#16834a]",
  warning: "bg-[#e0a100]",
  danger: "bg-[#c62828]",
  info: "bg-[#5954ff]",
  neutral: "bg-[#9a9aa6]",
};

const PILL = "inline-flex h-7 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border-[0.5px] border-[#ccc] px-2.5 text-xs font-medium dark:border-transparent";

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
        <span className={cn(PILL, TONE_CLASS[tone])}>
          <span aria-hidden="true" className={cn("size-2 shrink-0 rounded-full", DOT_CLASS[tone])} />
          {label}
        </span>
        {props.sub ? <span className="mt-1 pl-1 text-xs text-muted-foreground">{props.sub}</span> : null}
      </span>
    );
  }
  return (
    <span data-slot="status-badge" data-tone={tone} className={cn(PILL, TONE_CLASS[tone], props.className)}>
      <span aria-hidden="true" className={cn("size-2 rounded-full", DOT_CLASS[tone])} />
      {label}
    </span>
  );
}
