"use client";

import type { StaffRole } from "@lendwise/api-types";
import { useState } from "react";

import { Icon } from "@/components/ui/Icon";
import { Modal } from "@/components/ui/Modal";
import { ROLE_HINTS, ROLE_LABELS, STAFF_ROLES } from "@/lib/roles";

import { SettingsPage } from "./SettingsShell";

const ACCESS_LIST: { area: string; admin: string; auditor: string }[] = [
  { area: "Overview and reports", admin: "View", auditor: "View" },
  { area: "Loan applications", admin: "View, approve and reject", auditor: "View" },
  { area: "Loans and payouts", admin: "View and release payouts", auditor: "View" },
  { area: "Customers and identity", admin: "View and decide ID checks", auditor: "View" },
  { area: "Borrowing levels", admin: "Draft and publish (a second admin publishes)", auditor: "View" },
  { area: "Support", admin: "Read, reply and resolve", auditor: "Read" },
  { area: "Team management", admin: "Invite, change roles, deactivate", auditor: "No access" },
  { area: "Privacy requests", admin: "View and close", auditor: "View" },
  { area: "Activity history", admin: "View", auditor: "View" },
];

/** Figma "LendWise / Settings / Roles & permissions". Roles are fixed (ADR 0035). */
export function Roles() {
  const [open, setOpen] = useState<StaffRole | null>(null);
  return (
    <SettingsPage title="Roles & permissions" description="Control access to administrative features.">
      <ul className="grid gap-4">
        {STAFF_ROLES.map((r) => (
          <li key={r} className="lw-rise flex flex-col items-start gap-4 rounded-3xl border border-line bg-surface px-4 py-5 sm:flex-row sm:items-center sm:px-6 sm:py-6">
            <span className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-lavender-100">
              <Icon name={r === "admin" ? "security-user" : "customers"} className="text-brand" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-base font-medium text-ink">{ROLE_LABELS[r]}</p>
              <p className="mt-1 text-sm text-ink-2">{ROLE_HINTS[r]}</p>
            </div>
            <button type="button" onClick={() => setOpen(r)} className="h-11 w-full shrink-0 rounded-xl border border-line text-sm text-ink hover:bg-canvas sm:w-[132px]">
              View access
            </button>
          </li>
        ))}
      </ul>
      {open ? (
        <Modal title={`${ROLE_LABELS[open]} access`} description={ROLE_HINTS[open]} onClose={() => setOpen(null)} width={560}>
          <dl className="divide-y divide-line">
            {ACCESS_LIST.map((a) => (
              <div key={a.area} className="flex justify-between gap-4 py-3 text-sm">
                <dt className="text-ink">{a.area}</dt>
                <dd className={a[open] === "No access" ? "text-ink-2" : "text-right text-ink"}>{a[open]}</dd>
              </div>
            ))}
          </dl>
        </Modal>
      ) : null}
    </SettingsPage>
  );
}
