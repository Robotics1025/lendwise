import { formatDateTime, formatMoney, formatTerm } from "@/lib/format";
import type { ApplicationView } from "@/lib/types";

const STATUS_STYLE: Record<ApplicationView["status"], string> = {
  submitted: "bg-amber-100 text-amber-900 dark:bg-amber-900/40 dark:text-amber-100",
  approved: "bg-emerald-100 text-emerald-900 dark:bg-emerald-900/40 dark:text-emerald-100",
  rejected: "bg-red-100 text-red-900 dark:bg-red-900/40 dark:text-red-100",
};

export function StatusBadge({ status }: { status: ApplicationView["status"] }) {
  const label = status === "submitted" ? "Awaiting decision" : status === "approved" ? "Approved" : "Rejected";
  return (
    <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ${STATUS_STYLE[status]}`}>
      {label}
    </span>
  );
}

export function ApplicationDetails({ app }: { app: ApplicationView }) {
  const rows: Array<[string, React.ReactNode]> = [
    ["Amount requested", <span key="a" className="text-lg font-semibold tabular-nums">{formatMoney(app.amount, app.currency)}</span>],
    ["Term", formatTerm(app.term_months)],
    ["Product", <span key="p"><code className="font-mono">{app.product_id}</code> · version {app.product_version}</span>],
    ["Borrower", <code key="b" className="font-mono">{app.borrower_id}</code>],
    ["Submitted", <time key="s" dateTime={app.submitted_at}>{formatDateTime(app.submitted_at)}</time>],
    ["Status", <StatusBadge key="st" status={app.status} />],
  ];
  return (
    <section aria-labelledby="details-heading" className="card">
      <h2 id="details-heading" className="card-title">Application details</h2>
      <dl className="grid grid-cols-1 gap-x-6 gap-y-3 sm:grid-cols-2">
        {rows.map(([label, value]) => (
          <div key={label}>
            <dt className="text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">{label}</dt>
            <dd className="mt-0.5 break-words">{value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
