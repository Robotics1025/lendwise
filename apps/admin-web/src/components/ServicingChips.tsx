import type { LoanStatus, OverdueBucket, PaymentKind, PaymentStatus } from "@lendwise/api-types";
import { StatusChip, type StatusTone } from "@lendwise/ui";

import { BUCKET_LABELS, LOAN_STATUS_LABELS, METHOD_LABELS, PAYMENT_KIND_LABELS, PAYMENT_STATUS_LABELS, type PaymentMethodKind } from "@/lib/servicing";

import { Icon, type IconName } from "./Icon";

/** Status chips for loans and payments: an icon and a word, so colour is never the only signal. */
function Chip({ tone, label, icon }: { tone: StatusTone; label: string; icon: IconName }) {
  return <StatusChip tone={tone} label={label} icon={<Icon name={icon} size={16} />} className="whitespace-nowrap" />;
}

const LOAN: Record<LoanStatus, { tone: StatusTone; icon: IconName }> = {
  awaiting_payout: { tone: "info", icon: "hourglass" },
  payout_failed: { tone: "danger", icon: "circle-x" },
  active: { tone: "success", icon: "circle-check" },
  repaid: { tone: "neutral", icon: "archive" },
};

/** Loan status; an active loan with days overdue reads "Overdue · N days". */
export function LoanStatusChip({ status, daysOverdue = 0 }: { status: LoanStatus; daysOverdue?: number }) {
  if (status === "active" && daysOverdue > 0) {
    return <Chip tone="warning" icon="triangle-alert" label={`Overdue · ${daysOverdue} ${daysOverdue === 1 ? "day" : "days"}`} />;
  }
  const s = LOAN[status] ?? { tone: "neutral" as const, icon: "circle" as const };
  return <Chip tone={s.tone} icon={s.icon} label={LOAN_STATUS_LABELS[status] ?? status} />;
}

const PAYMENT: Record<PaymentStatus, { tone: StatusTone; icon: IconName }> = {
  held: { tone: "neutral", icon: "lock" },
  pending: { tone: "info", icon: "hourglass" },
  succeeded: { tone: "success", icon: "circle-check" },
  failed: { tone: "danger", icon: "circle-x" },
  unknown: { tone: "warning", icon: "circle-help" },
};

export function PaymentStatusChip({ status }: { status: PaymentStatus }) {
  const s = PAYMENT[status] ?? { tone: "neutral" as const, icon: "circle" as const };
  return <Chip tone={s.tone} icon={s.icon} label={PAYMENT_STATUS_LABELS[status] ?? status} />;
}

/** Small neutral tag: "Mobile money" / "Card". */
export function MethodTag({ method }: { method: PaymentMethodKind }) {
  return (
    <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-chip bg-surface-raised px-2.5 py-0.5 text-xs font-medium text-text ring-1 ring-line">
      <Icon name={method === "card" ? "wallet" : "smartphone"} size={14} />
      {METHOD_LABELS[method]}
    </span>
  );
}

export function KindTag({ kind }: { kind: PaymentKind }) {
  return (
    <span className="inline-flex items-center gap-1 whitespace-nowrap text-sm font-semibold">
      <Icon name={kind === "payout" ? "send" : "banknote"} size={16} className="text-brand-green-text" />
      {PAYMENT_KIND_LABELS[kind]}
    </span>
  );
}

const BUCKET: Record<OverdueBucket, StatusTone> = { "1-7": "info", "8-30": "warning", "31+": "danger" };

export function BucketChip({ bucket }: { bucket: OverdueBucket }) {
  return <Chip tone={BUCKET[bucket] ?? "neutral"} icon="clock" label={BUCKET_LABELS[bucket] ?? bucket} />;
}
