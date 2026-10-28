import Link from "next/link";

import type { NavItem } from "@/lib/nav";

import { Icon } from "../Icon";

const WHAT: Record<string, string> = {
  "/loans": "Active loans, balances and schedules after disbursement.",
  "/collections": "Arrears follow-up, promises to pay and reminders.",
  "/payments": "Disbursements and repayments with Mobile Money reconciliation.",
  "/portfolio": "Portfolio at risk, vintages and product performance.",
  "/customers": "One view of each borrower across applications and loans.",
  "/audit-log": "Every staff action and document view, searchable for audits.",
};

/** Placeholder for phase 2 and 3 areas: honest about what is not built yet. */
export function ComingSoon({ item }: { item: NavItem }) {
  return (
    <div className="mx-auto flex max-w-xl flex-col items-center gap-4 py-12 text-center">
      <span className="flex size-16 items-center justify-center rounded-full bg-coral-wash text-text">
        <Icon name={item.icon} size={30} />
      </span>
      <p className="inline-flex items-center gap-1.5 rounded-chip border border-text-muted px-3 py-1 text-sm font-medium text-text-muted">
        <Icon name="construction" size={16} />
        Coming in phase {item.phase}
      </p>
      <h1 className="page-title">{item.label}</h1>
      <p className="text-text-muted">{WHAT[item.href] ?? "This area is planned for a later phase."}</p>
      <Link href="/" className="btn-secondary">
        <Icon name="arrow-left" size={18} />
        Back to Home
      </Link>
    </div>
  );
}
