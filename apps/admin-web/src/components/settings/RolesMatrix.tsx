"use client";

import type { Role, StaffRole } from "@lendwise/api-types";
import { Check, Info } from "lucide-react";
import { useState } from "react";

import { useMe } from "@/components/shell/MeContext";
import { PORTFOLIO_READERS } from "@/lib/portfolio";
import { ACCESS, ROLE_HINTS, ROLE_LABELS, STAFF_ROLES, isStaffRole } from "@/lib/roles";
import { AUDIT_READERS, CUSTOMER_READERS, LOAN_READERS, PAYOUT_RELEASERS } from "@/lib/servicing";
import { SUPPORT_READERS, SUPPORT_RESPONDERS } from "@/lib/support";
import { cn } from "@/lib/utils";

/** One task in the grid. A missing column means the task has no such step. */
export interface Permission {
  task: string;
  hint: string;
  view?: readonly Role[];
  work?: readonly Role[];
  approve?: readonly Role[];
}

/**
 * What each role can do, built from the same access lists the console uses to show pages and
 * buttons. The lending service enforces the same rules, so this grid is read-only.
 */
export const PERMISSIONS: readonly Permission[] = [
  { task: "Loan requests", hint: "Applications the system can't decide alone", view: ACCESS.applications, work: ACCESS.decideApplications },
  { task: "Hand out work", hint: "Give a request or ID check to another officer", work: ACCESS.assignAnyone },
  { task: "ID checks", hint: "Confirm IDs the system flags", view: ACCESS.identityReviews, work: ACCESS.decideIdentity },
  { task: "ID photos", hint: "See the uploaded ID documents", view: ACCESS.identityDocuments },
  { task: "Loans and payments", hint: "The loan book, schedules, payouts and repayments", view: LOAN_READERS },
  { task: "Release payouts", hint: "Send the money to the borrower", work: PAYOUT_RELEASERS },
  { task: "Customers", hint: "Profiles, levels and history", view: CUSTOMER_READERS },
  { task: "One customer's limit", hint: "Raise or lower what one person can borrow", view: ACCESS.borrowerLimits, work: ACCESS.adjustLimits },
  { task: "Chats and tickets", hint: "Borrower questions and complaints", view: SUPPORT_READERS, work: SUPPORT_RESPONDERS },
  { task: "Loan products", hint: "Amounts, rates and fees", view: ACCESS.products, work: ACCESS.draftProducts, approve: ACCESS.approveProducts },
  { task: "Borrowing limit rules", hint: "How much each level can borrow", view: ACCESS.limitPolicies, work: ACCESS.draftLimitPolicies, approve: ACCESS.approveLimitPolicies },
  { task: "Staff and access", hint: "Invite staff and change their roles", view: ACCESS.staff, work: ACCESS.staff },
  { task: "Audit log", hint: "Who did what, and when", view: AUDIT_READERS },
  { task: "Reports", hint: "The loan book in figures", view: PORTFOLIO_READERS },
];

const COLUMNS = [
  { key: "view", label: "View" },
  { key: "work", label: "Work on" },
  { key: "approve", label: "Approve" },
] as const;

type Mark = "yes" | "no" | "none";

export function markFor(roles: readonly Role[] | undefined, role: StaffRole): Mark {
  if (!roles) return "none";
  return roles.includes(role) ? "yes" : "no";
}

function MarkIcon({ mark, small }: { mark: Mark; small?: boolean }) {
  const size = small ? "size-[18px]" : "size-6";
  if (mark === "yes")
    return (
      <span className={cn("inline-flex items-center justify-center rounded-full bg-primary text-primary-foreground", size)}>
        <Check aria-hidden="true" className={small ? "size-3" : "size-3.5"} strokeWidth={3} />
        <span className="sr-only">Allowed</span>
      </span>
    );
  if (mark === "no")
    return (
      <span className={cn("inline-block rounded-full border-[1.5px] border-muted-foreground/40", size)}>
        <span className="sr-only">Not allowed</span>
      </span>
    );
  return (
    <span className="text-muted-foreground/50">
      <span aria-hidden="true">—</span>
      <span className="sr-only">Does not apply</span>
    </span>
  );
}

/** Settings › Roles & permissions: pick a role on the left, see what it can do on the right. */
export function RolesMatrix() {
  const me = useMe();
  const mine = me.roles.filter(isStaffRole);
  const [role, setRole] = useState<StaffRole>(mine[0] ?? "loan_officer");

  return (
    <div className="grid gap-6 lg:grid-cols-[17rem_minmax(0,1fr)]">
      <div className="grid content-start gap-2.5">
        <p id="roles-list-label" className="text-[0.7rem] font-semibold tracking-[0.08em] text-muted-foreground uppercase">
          Roles
        </p>
        <ul aria-labelledby="roles-list-label" className="grid gap-2">
          {STAFF_ROLES.map((r) => {
            const on = r === role;
            return (
              <li key={r}>
                <button
                  type="button"
                  aria-pressed={on}
                  onClick={() => setRole(r)}
                  className={cn(
                    "grid w-full gap-1 rounded-xl border px-4 py-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring",
                    on ? "border-primary bg-accent" : "border-border bg-card hover:bg-muted",
                  )}
                >
                  <span className="flex items-center justify-between gap-2">
                    <span className={cn("text-sm font-semibold", on ? "text-accent-foreground" : "text-foreground")}>{ROLE_LABELS[r]}</span>
                    {mine.includes(r) ? <span className="rounded-full bg-muted px-2 text-[0.7rem] leading-5 font-semibold text-muted-foreground uppercase">You</span> : null}
                  </span>
                  <span className="text-xs text-muted-foreground">{ROLE_HINTS[r]}</span>
                </button>
              </li>
            );
          })}
        </ul>
      </div>

      <div className="grid min-w-0 content-start gap-3">
        <p className="flex items-start gap-2.5 rounded-xl bg-accent/60 px-4 py-3 text-sm text-accent-foreground">
          <Info aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
          Roles are fixed by the lending service, so nobody can widen their own access. Admins choose who has which role.
        </p>
        <div className="grid gap-1 py-1">
          <h3 className="text-lg font-bold text-foreground">{ROLE_LABELS[role]}</h3>
          <p className="text-sm text-muted-foreground">{ROLE_HINTS[role]}</p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[34rem] border-separate border-spacing-y-2 text-sm">
            <caption className="sr-only">What a {ROLE_LABELS[role]} can do</caption>
            <thead>
              <tr className="text-[0.7rem] font-semibold tracking-[0.08em] text-muted-foreground uppercase">
                <th scope="col" className="px-4 pb-1 text-left font-semibold">
                  Permission
                </th>
                {COLUMNS.map((c) => (
                  <th key={c.key} scope="col" className="w-24 pb-1 text-center font-semibold">
                    {c.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {PERMISSIONS.map((p) => (
                <tr key={p.task} className="bg-card">
                  <th scope="row" className="rounded-l-xl border-y border-l border-border px-4 py-3 text-left font-normal">
                    <span className="block font-medium text-foreground">{p.task}</span>
                    <span className="block text-xs text-muted-foreground">{p.hint}</span>
                  </th>
                  {COLUMNS.map((c, i) => (
                    <td key={c.key} className={cn("border-y border-border py-3 text-center", i === COLUMNS.length - 1 && "rounded-r-xl border-r")}>
                      <MarkIcon mark={markFor(p[c.key], role)} />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <ul aria-label="Key" className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-muted-foreground">
          <li className="flex items-center gap-1.5">
            <MarkIcon mark="yes" small /> <span aria-hidden="true">Allowed</span>
          </li>
          <li className="flex items-center gap-1.5">
            <MarkIcon mark="no" small /> <span aria-hidden="true">Not allowed</span>
          </li>
          <li className="flex items-center gap-1.5">
            <MarkIcon mark="none" small /> <span aria-hidden="true">Does not apply</span>
          </li>
        </ul>
      </div>
    </div>
  );
}
