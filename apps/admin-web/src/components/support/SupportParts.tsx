import type { SupportCategory, SupportTicketStatus } from "@lendwise/api-types";
import { StatusChip, type StatusTone } from "@lendwise/ui";

import { CATEGORY_LABELS, STATUS_LABELS } from "@/lib/support";

import { Icon, type IconName } from "../Icon";

const STATUS: Record<SupportTicketStatus, { tone: StatusTone; icon: IconName }> = {
  open: { tone: "warning", icon: "message-circle" },
  answered: { tone: "success", icon: "circle-check" },
  closed: { tone: "neutral", icon: "archive" },
};

/** Ticket status: icon and text, colour is never the only signal. */
export function TicketStatusChip({ status }: { status: SupportTicketStatus }) {
  const s = STATUS[status] ?? STATUS.open;
  return <StatusChip tone={s.tone} label={STATUS_LABELS[status] ?? status} icon={<Icon name={s.icon} size={16} />} className="whitespace-nowrap" />;
}

export const CATEGORY_ICONS: Record<SupportCategory, IconName> = {
  loan: "wallet",
  repayment: "receipt",
  payout: "banknote",
  account: "user",
  id_check: "id-card",
  other: "circle-help",
};

export function CategoryTag({ category }: { category: SupportCategory }) {
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-surface-raised px-2.5 py-0.5 text-xs font-medium text-text ring-1 ring-line">
      <Icon name={CATEGORY_ICONS[category] ?? "circle-help"} size={14} />
      {CATEGORY_LABELS[category] ?? category}
    </span>
  );
}
