import type { ApplicationStatus } from "@/lib/api-types";

const STYLES: Record<ApplicationStatus, { label: string; className: string }> = {
  submitted: { label: "Submitted, under review", className: "bg-amber-50 text-amber-900 ring-amber-300" },
  approved: { label: "Approved", className: "bg-emerald-50 text-emerald-900 ring-emerald-300" },
  rejected: { label: "Not approved", className: "bg-rose-50 text-rose-900 ring-rose-300" },
};

export function StatusBadge({ status }: { status: string }) {
  const style = STYLES[status as ApplicationStatus] ?? {
    label: status,
    className: "bg-slate-100 text-slate-900 ring-slate-300",
  };
  return (
    <span
      className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-sm font-medium ring-1 ring-inset ${style.className}`}
    >
      {style.label}
    </span>
  );
}
